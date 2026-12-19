-- JOVAN rebuild · 0003 · server-side functions, triggers, guards
-- Money-critical functions are SECURITY DEFINER and executable only by the
-- server (service role / postgres), never by anon or authenticated browsers.

-- ── New auth user → profile ────────────────────────────────────────────────
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, role, full_name, avatar_url)
  values (
    new.id,
    -- Never trust metadata for admin. Only customer or vendor may self-select.
    case when new.raw_user_meta_data->>'role' = 'vendor'
         then 'vendor'::public.user_role else 'customer'::public.user_role end,
    nullif(new.raw_user_meta_data->>'full_name', ''),
    nullif(new.raw_user_meta_data->>'avatar_url', '')
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── Column guards: users cannot promote themselves or edit money fields ────
create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Account role cannot be changed here';
    end if;
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.protect_profile_fields();

create or replace function public.protect_vendor_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if (new.status is distinct from old.status
        and (new.status = 'suspended' or old.status = 'suspended'))
       or new.plan is distinct from old.plan
       or new.featured_until is distinct from old.featured_until
       or new.commission_override_bps is distinct from old.commission_override_bps
       or new.paystack_subaccount_code is distinct from old.paystack_subaccount_code
       or new.owner_id is distinct from old.owner_id then
      raise exception 'That vendor field is managed by JOVAN';
    end if;
  end if;
  return new;
end $$;
create trigger vendors_guard before update on public.vendors
  for each row execute function public.protect_vendor_fields();

-- published_at is owned by the server, never by the client
create or replace function public.set_vendor_published_at()
returns trigger language plpgsql as $$
begin
  if new.status = 'published' and old.status is distinct from 'published' then
    new.published_at := now();
  elsif new.status is not distinct from old.status then
    new.published_at := old.published_at;
  end if;
  return new;
end $$;
create trigger vendors_published_at before update on public.vendors
  for each row execute function public.set_vendor_published_at();

-- Opening a store makes you a vendor; closing your last store makes you a customer again.
create or replace function public.sync_vendor_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.profiles set role = 'vendor' where id = new.owner_id and role = 'customer';
    return new;
  elsif tg_op = 'DELETE' then
    if not exists (select 1 from public.vendors where owner_id = old.owner_id) then
      update public.profiles set role = 'customer' where id = old.owner_id and role = 'vendor';
    end if;
    return old;
  end if;
  return null;
end $$;
create trigger vendors_sync_role_insert after insert on public.vendors
  for each row execute function public.sync_vendor_role();
create trigger vendors_sync_role_delete after delete on public.vendors
  for each row execute function public.sync_vendor_role();

create or replace function public.protect_order_item_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.order_id is distinct from old.order_id
       or new.vendor_id is distinct from old.vendor_id
       or new.product_id is distinct from old.product_id
       or new.unit_price_kobo is distinct from old.unit_price_kobo
       or new.quantity is distinct from old.quantity
       or new.line_total_kobo is distinct from old.line_total_kobo
       or new.commission_bps is distinct from old.commission_bps
       or new.commission_kobo is distinct from old.commission_kobo
       or new.vendor_net_kobo is distinct from old.vendor_net_kobo
       or new.payout_id is distinct from old.payout_id then
      raise exception 'Only fulfilment status can be updated here';
    end if;
    if new.fulfillment_status is distinct from old.fulfillment_status
       and (old.fulfillment_status, new.fulfillment_status) not in
           (('paid','processing'), ('processing','shipped'), ('shipped','delivered'),
            ('paid','shipped'), ('paid','delivered')) then
      raise exception 'Invalid fulfilment transition from % to %', old.fulfillment_status, new.fulfillment_status;
    end if;
  end if;
  return new;
end $$;
create trigger order_items_guard before update on public.order_items
  for each row execute function public.protect_order_item_fields();

-- ── Notifications helper ───────────────────────────────────────────────────
create or replace function public.send_notification(
  p_user uuid, p_kind text, p_title text, p_body text default null, p_data jsonb default '{}'::jsonb
) returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, kind, title, body, data)
  select p_user, p_kind, p_title, p_body, p_data where p_user is not null;
$$;

-- ── Order number ──────────────────────────────────────────────────────────
create or replace function public.new_order_number()
returns text language sql volatile as $$
  select 'JV' || to_char(now(), 'YYMMDD') || '-' ||
         upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
$$;

-- ── Place order (server only) ─────────────────────────────────────────────
-- Validates products and stock under lock, snapshots commission per line,
-- computes delivery per vendor and an optional discount, then writes the order.
create or replace function public.place_order(
  p_customer_id uuid,
  p_email       text,
  p_name        text,
  p_phone       text,
  p_address     jsonb,
  p_items       jsonb,
  p_discount_code text default null,
  p_notes       text default null
) returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  v_in        record;
  v_product   public.products;
  v_vendor    public.vendors;
  v_bps       integer;
  v_qty       integer;
  v_line      bigint;
  v_commission bigint;
  v_net       bigint;
  v_lines     jsonb := '[]'::jsonb;
  v_vtotals   jsonb := '{}'::jsonb;
  v_vmeta     jsonb := '{}'::jsonb;
  v_subtotal  bigint := 0;
  v_delivery  bigint := 0;
  v_discount  bigint := 0;
  v_total     bigint;
  v_order     public.orders;
  v_line_json jsonb;
  v_vrec      record;
  v_drec      record;
  v_code      text;
  v_fee       bigint;
  v_threshold bigint;
  v_vsub      bigint;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Cart is empty';
  end if;
  if p_email is null or position('@' in p_email) = 0 then
    raise exception 'A valid email is required';
  end if;

  for v_in in
    select (i->>'product_id')::uuid as pid, sum((i->>'quantity')::int) as qty
    from jsonb_array_elements(p_items) i
    group by 1
  loop
    v_qty := v_in.qty;
    if v_qty is null or v_qty < 1 then raise exception 'Invalid quantity'; end if;

    select * into v_product from public.products
      where id = v_in.pid and status = 'active' for update;
    if not found then raise exception 'A product in your cart is no longer available'; end if;

    select * into v_vendor from public.vendors where id = v_product.vendor_id;
    if v_vendor.status <> 'published' then
      raise exception 'The store selling % is not open right now', v_product.title;
    end if;
    if v_product.stock < v_qty then
      raise exception 'Only % left of %', v_product.stock, v_product.title;
    end if;

    select commission_bps into v_bps from public.categories where id = v_product.category_id;
    v_bps := coalesce(v_vendor.commission_override_bps, v_bps, 1500);

    v_line := v_product.price_kobo * v_qty;
    v_commission := (v_line * v_bps) / 10000;
    v_net := v_line - v_commission;

    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id, 'vendor_id', v_vendor.id,
      'title', v_product.title, 'image', coalesce(v_product.images->>0, ''),
      'unit_price', v_product.price_kobo, 'quantity', v_qty, 'line_total', v_line,
      'commission_bps', v_bps, 'commission', v_commission, 'vendor_net', v_net));

    v_subtotal := v_subtotal + v_line;
    v_vtotals := jsonb_set(v_vtotals, array[v_vendor.id::text],
      to_jsonb(coalesce((v_vtotals->>v_vendor.id::text)::bigint, 0) + v_line), true);
    v_vmeta := jsonb_set(v_vmeta, array[v_vendor.id::text],
      jsonb_build_object('delivery', v_vendor.delivery_fee_kobo,
                         'threshold', v_vendor.free_delivery_threshold_kobo), true);
  end loop;

  for v_vrec in select key as k, value as val from jsonb_each(v_vtotals) loop
    v_vsub := (v_vrec.val)::text::bigint;
    v_fee := coalesce((v_vmeta->v_vrec.k->>'delivery')::bigint, 0);
    v_threshold := (v_vmeta->v_vrec.k->>'threshold')::bigint;
    if v_threshold is not null and v_vsub >= v_threshold then v_fee := 0; end if;
    v_delivery := v_delivery + v_fee;
  end loop;

  if p_discount_code is not null and length(trim(p_discount_code)) > 0 then
    v_code := upper(trim(p_discount_code));
    select * into v_drec from public.discount_codes
      where code = v_code and active
        and starts_at <= now() and (ends_at is null or ends_at > now())
        and (max_uses is null or uses < max_uses)
      for update;
    if not found then raise exception 'That discount code is not valid'; end if;
    if v_drec.vendor_id is not null and not (v_vtotals ? v_drec.vendor_id::text) then
      raise exception 'That discount code does not apply to this order';
    end if;
    if v_drec.kind = 'percent' then
      v_discount := (v_subtotal * v_drec.value) / 100;
    else
      v_discount := v_drec.value; -- fixed codes store kobo
    end if;
    v_discount := least(v_discount, v_subtotal);
    update public.discount_codes set uses = uses + 1 where code = v_code;
  end if;

  v_total := greatest(v_subtotal + v_delivery - v_discount, 0);

  insert into public.orders (
    order_number, customer_id, customer_email, customer_name, customer_phone,
    delivery_address, subtotal_kobo, delivery_kobo, discount_kobo, total_kobo,
    discount_code, notes)
  values (
    public.new_order_number(), p_customer_id, lower(trim(p_email)), p_name, p_phone,
    p_address, v_subtotal, v_delivery, v_discount, v_total, v_code, p_notes)
  returning * into v_order;

  for v_line_json in select value from jsonb_array_elements(v_lines) loop
    insert into public.order_items (
      order_id, product_id, vendor_id, title_snapshot, image_snapshot,
      unit_price_kobo, quantity, line_total_kobo, commission_bps, commission_kobo, vendor_net_kobo)
    values (
      v_order.id, (v_line_json->>'product_id')::uuid, (v_line_json->>'vendor_id')::uuid,
      v_line_json->>'title', nullif(v_line_json->>'image', ''),
      (v_line_json->>'unit_price')::bigint, (v_line_json->>'quantity')::int,
      (v_line_json->>'line_total')::bigint, (v_line_json->>'commission_bps')::int,
      (v_line_json->>'commission')::bigint, (v_line_json->>'vendor_net')::bigint);

    update public.products
      set stock = stock - (v_line_json->>'quantity')::int
      where id = (v_line_json->>'product_id')::uuid;
  end loop;

  for v_vrec in select distinct e->>'vendor_id' as vid from jsonb_array_elements(v_lines) e loop
    perform public.send_notification(
      (select owner_id from public.vendors where id = v_vrec.vid::uuid),
      'order', 'New order received', 'Order ' || v_order.order_number || ' is awaiting payment.',
      jsonb_build_object('order_id', v_order.id));
  end loop;

  return v_order;
end $$;

-- ── Confirm payment (webhook / verify, server only, idempotent) ────────────
create or replace function public.confirm_payment(
  p_event_key text, p_reference text, p_amount_kobo bigint, p_channel text,
  p_gateway_response text, p_paid_at timestamptz, p_raw jsonb
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_event_id bigint;
  v_order public.orders;
  v_owner uuid;
begin
  insert into public.paystack_events (event_key, event, reference, payload)
  values (p_event_key, 'charge.success', p_reference, p_raw)
  on conflict (event_key) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    return false; -- already received
  end if;

  begin
    select * into v_order from public.orders
      where paystack_reference = p_reference for update;
    if not found then raise exception 'Unknown payment reference %', p_reference; end if;

    if v_order.payment_status = 'success' then
      update public.paystack_events set processed = true, processed_at = now() where id = v_event_id;
      return false;
    end if;

    if p_amount_kobo <> v_order.total_kobo then
      raise exception 'Amount mismatch: paid % but order is %', p_amount_kobo, v_order.total_kobo;
    end if;

    update public.payments set
      status = 'success', channel = p_channel, gateway_response = p_gateway_response,
      paid_at = coalesce(p_paid_at, now()), raw = p_raw
      where reference = p_reference;

    if not found then
      insert into public.payments (order_id, reference, amount_kobo, status, channel, gateway_response, paid_at, raw)
      values (v_order.id, p_reference, p_amount_kobo, 'success', p_channel, p_gateway_response, coalesce(p_paid_at, now()), p_raw);
    end if;

    update public.orders set payment_status = 'success', status = 'paid' where id = v_order.id;
    update public.order_items set fulfillment_status = 'paid' where order_id = v_order.id;

    perform public.send_notification(v_order.customer_id, 'payment', 'Payment confirmed',
      'We received your payment for ' || v_order.order_number || '.', jsonb_build_object('order_id', v_order.id));

    for v_owner in
      select owner_id from public.vendors
      where id in (select distinct vendor_id from public.order_items where order_id = v_order.id)
    loop
      perform public.send_notification(v_owner, 'sale', 'You have a paid order',
        'Order ' || v_order.order_number || ' is paid and ready to fulfil.',
        jsonb_build_object('order_id', v_order.id));
    end loop;

    update public.paystack_events set processed = true, processed_at = now() where id = v_event_id;
    return true;
  exception when others then
    update public.paystack_events set error = sqlerrm where id = v_event_id;
    return false;
  end;
end $$;

-- ── Cancel unpaid order (restock once) ───────────────────────────────────
create or replace function public.cancel_unpaid_order(p_order_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.payment_status <> 'pending' or v_order.status <> 'pending_payment' then
    raise exception 'Only unpaid orders can be cancelled here';
  end if;

  update public.products p
    set stock = p.stock + oi.quantity
    from public.order_items oi
    where oi.order_id = p_order_id and oi.product_id = p.id;

  update public.orders
    set status = 'cancelled', payment_status = 'abandoned',
        notes = coalesce(notes || ' · ', '') || coalesce(p_reason, 'cancelled')
    where id = p_order_id;
  update public.payments set status = 'abandoned' where order_id = p_order_id and status = 'pending';
end $$;

-- ── Expire stale unpaid orders (called by the daily cron) ───────────────
create or replace function public.expire_pending_orders(p_minutes integer default 30)
returns integer language plpgsql security definer set search_path = public as $$
declare v_row record; v_count integer := 0;
begin
  for v_row in
    select id from public.orders
    where status = 'pending_payment' and payment_status = 'pending'
      and created_at < now() - make_interval(mins => p_minutes)
  loop
    begin
      perform public.cancel_unpaid_order(v_row.id, 'expired');
      v_count := v_count + 1;
    exception when others then null; -- never let one bad order stop the sweep
    end;
  end loop;
  return v_count;
end $$;

-- ── Settlement ledger (split mode: Paystack already split at checkout) ────
create or replace function public.release_payouts(p_release_after_days integer default 7)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_vendor record;
  v_payout_id uuid;
  v_count integer := 0;
begin
  for v_vendor in
    select oi.vendor_id, sum(oi.vendor_net_kobo) as total
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where oi.payout_id is null
      and o.payment_status = 'success'
      and o.status in ('delivered', 'completed')
      and o.updated_at < now() - make_interval(days => p_release_after_days)
    group by oi.vendor_id
  loop
    insert into public.payouts (vendor_id, amount_kobo, status, period_start, period_end)
    values (v_vendor.vendor_id, v_vendor.total, 'pending', current_date, current_date)
    returning id into v_payout_id;

    update public.order_items oi
      set payout_id = v_payout_id
      from public.orders o
      where o.id = oi.order_id
        and oi.vendor_id = v_vendor.vendor_id
        and oi.payout_id is null
        and o.payment_status = 'success'
        and o.status in ('delivered', 'completed')
        and o.updated_at < now() - make_interval(days => p_release_after_days);

    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- ── Verified reviews only ─────────────────────────────────────────────────
create or replace function public.validate_review()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where oi.id = new.order_item_id
      and o.customer_id = new.customer_id
      and o.payment_status = 'success'
      and oi.product_id = new.product_id
  ) then
    raise exception 'Only customers who bought this item can review it';
  end if;
  new.status := 'pending'; -- admin moderates before publication
  return new;
end $$;
create trigger reviews_validate before insert on public.reviews
  for each row execute function public.validate_review();

-- ── AI credits ────────────────────────────────────────────────────────────
create or replace function public.consume_ai_credit(p_vendor_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_period date := date_trunc('month', now())::date; v_used integer; v_limit integer;
begin
  insert into public.ai_usage (vendor_id, period) values (p_vendor_id, v_period)
    on conflict (vendor_id, period) do nothing;
  select used, limit_count into v_used, v_limit from public.ai_usage
    where vendor_id = p_vendor_id and period = v_period for update;
  if v_used >= v_limit then return false; end if;
  update public.ai_usage set used = used + 1 where vendor_id = p_vendor_id and period = v_period;
  return true;
end $$;

-- ── Vendor earnings view ─────────────────────────────────────────────────
create view public.vendor_earnings with (security_invoker = true) as
select vendor_id,
  sum(vendor_net_kobo) filter (where payout_id is null) as unsettled_kobo,
  sum(vendor_net_kobo) as lifetime_kobo,
  count(*) filter (where payout_id is null) as unsettled_items
from public.order_items
group by vendor_id;

-- ── Comments ─────────────────────────────────────────────────────────────
comment on column public.discount_codes.value is 'percent codes: whole percent; fixed codes: kobo';

-- ── Privileges: lock down the money functions ─────────────────────────────
revoke all on function public.place_order(uuid, text, text, text, jsonb, jsonb, text, text) from public, anon, authenticated;
revoke all on function public.confirm_payment(text, text, bigint, text, text, timestamptz, jsonb) from public, anon, authenticated;
revoke all on function public.release_payouts(integer) from public, anon, authenticated;
revoke all on function public.consume_ai_credit(uuid) from public, anon, authenticated;
revoke all on function public.cancel_unpaid_order(uuid, text) from public, anon, authenticated;
revoke all on function public.expire_pending_orders(integer) from public, anon, authenticated;
grant execute on function public.place_order(uuid, text, text, text, jsonb, jsonb, text, text) to service_role;
grant execute on function public.confirm_payment(text, text, bigint, text, text, timestamptz, jsonb) to service_role;
grant execute on function public.release_payouts(integer) to service_role;
grant execute on function public.consume_ai_credit(uuid) to service_role;
grant execute on function public.cancel_unpaid_order(uuid, text) to service_role;
grant execute on function public.expire_pending_orders(integer) to service_role;
grant select on public.vendor_earnings to authenticated;

-- ── Realtime for notifications (optional but useful) ────────────────────
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when others then null;
end $$;
