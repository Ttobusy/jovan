-- JOVAN rebuild · 0008 · direct vendor payment
-- The customer pays the vendor's own account, uploads proof and a transfer
-- reference, inside a time limit. JOVAN records it and the vendor confirms.
-- Because the vendor already holds the money, the platform commission becomes
-- a charge the vendor owes JOVAN - it is not netted from a payout.

-- ── Vendor customer-facing payment account ───────────────────────────────
create table public.vendor_payment_accounts (
  vendor_id     uuid primary key references public.vendors (id) on delete cascade,
  bank_name     text not null,
  account_number text not null check (account_number ~ '^[0-9]{10}$'),
  account_name  text not null,
  instructions  text,
  hold_minutes  integer not null default 60 check (hold_minutes between 5 and 1440),
  active        boolean not null default true,
  updated_at    timestamptz not null default now()
);
alter table public.vendor_payment_accounts enable row level security;
create trigger vendor_payment_accounts_updated_at before update on public.vendor_payment_accounts
  for each row execute function public.set_updated_at();

create policy vpa_vendor_all on public.vendor_payment_accounts for all
  using (public.owns_vendor(vendor_id)) with check (public.owns_vendor(vendor_id));
create policy vpa_admin_all on public.vendor_payment_accounts for all
  using (public.is_admin()) with check (public.is_admin());
create policy vpa_customer_read on public.vendor_payment_accounts for select to authenticated
  using (active and exists (select 1 from public.vendors v where v.id = vendor_id and v.status = 'published'));

grant select, insert, update, delete on public.vendor_payment_accounts to authenticated;
grant all on public.vendor_payment_accounts to service_role;

-- ── Order fields ─────────────────────────────────────────────────────────
alter table public.orders
  add column payment_due_at timestamptz,
  add column payment_proof_path text,
  add column vendor_payment_snapshot jsonb;

do $$ declare c text;
begin
  select conname into c from pg_constraint
  where conrelid = 'public.orders'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%payment_method%';
  if c is not null then execute format('alter table public.orders drop constraint %I', c); end if;
end $$;
alter table public.orders add constraint orders_payment_method_check
  check (payment_method in ('paystack', 'manual_transfer', 'vendor_direct'));

-- ── Commission owed by vendors who were paid directly ────────────────────
create table public.commission_charges (
  id         uuid primary key default gen_random_uuid(),
  vendor_id  uuid not null references public.vendors (id) on delete cascade,
  order_id   uuid not null references public.orders (id) on delete cascade,
  amount_kobo bigint not null check (amount_kobo >= 0),
  status     text not null default 'due' check (status in ('due', 'paid', 'waived')),
  paid_at    timestamptz,
  note       text,
  created_at timestamptz not null default now(),
  unique (order_id, vendor_id)
);
alter table public.commission_charges enable row level security;
create policy charges_vendor_read on public.commission_charges for select using (public.owns_vendor(vendor_id));
create policy charges_admin_all on public.commission_charges for all using (public.is_admin()) with check (public.is_admin());
grant select on public.commission_charges to authenticated;
grant all on public.commission_charges to service_role;

-- ── Private storage for payment proof ────────────────────────────────────
insert into storage.buckets (id, name, public) values ('payment-proofs', 'payment-proofs', false)
on conflict (id) do nothing;

create or replace function public.can_view_payment_proof(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_order uuid;
begin
  begin v_order := split_part(p_name, '/', 2)::uuid; exception when others then return false; end;
  return exists (
    select 1 from public.orders o
    where o.id = v_order
      and (o.customer_id = auth.uid() or public.is_admin()
        or exists (select 1 from public.order_items oi join public.vendors v on v.id = oi.vendor_id
                   where oi.order_id = o.id and v.owner_id = auth.uid()))
  );
end $$;
grant execute on function public.can_view_payment_proof(text) to authenticated;

create policy "proof upload own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "proof read by order parties" on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and public.can_view_payment_proof(name));
create policy "proof delete own folder" on storage.objects for delete to authenticated
  using (bucket_id = 'payment-proofs' and (storage.foldername(name))[1] = auth.uid()::text);

-- ── Customer submits the vendor transfer ────────────────────────────────
create or replace function public.submit_vendor_transfer(
  p_order_id uuid, p_customer_id uuid, p_sender_name text,
  p_reference text, p_proof_path text, p_note text default null
) returns void language plpgsql security definer set search_path = public as $$
declare v_order public.orders; v_owner uuid;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.customer_id is distinct from p_customer_id then raise exception 'This order is not yours'; end if;
  if v_order.payment_method <> 'vendor_direct' then raise exception 'This order is not a vendor payment'; end if;
  if v_order.payment_status <> 'pending' then raise exception 'This order is not awaiting payment'; end if;
  if v_order.payment_due_at is not null and v_order.payment_due_at < now() then
    raise exception 'The payment window has closed';
  end if;
  if length(trim(coalesce(p_sender_name, ''))) < 2 then raise exception 'Enter the name on the transfer'; end if;
  if length(trim(coalesce(p_reference, ''))) < 3 then raise exception 'Enter the transfer reference'; end if;
  if length(trim(coalesce(p_proof_path, ''))) < 3 then raise exception 'Upload your payment proof'; end if;

  update public.orders set
    manual_payment_submitted_at = now(),
    manual_payment_sender = left(trim(p_sender_name), 100),
    manual_payment_ref = left(trim(p_reference), 80),
    payment_proof_path = left(trim(p_proof_path), 500)
    where id = p_order_id;

  insert into public.payments (order_id, provider, reference, amount_kobo, status, raw)
  values (v_order.id, 'vendor_direct', 'VD-' || v_order.order_number, v_order.total_kobo, 'pending',
    jsonb_build_object('sender_name', p_sender_name, 'transfer_reference', p_reference,
      'proof_path', p_proof_path, 'note', left(coalesce(p_note, ''), 500), 'submitted_at', now()))
  on conflict (reference) do update set raw = excluded.raw, status = 'pending', updated_at = now();

  for v_owner in
    select distinct v.owner_id from public.order_items oi join public.vendors v on v.id = oi.vendor_id
    where oi.order_id = p_order_id
  loop
    perform public.send_notification(v_owner, 'manual_payment', 'A transfer was submitted',
      'Order ' || v_order.order_number || ' has a payment proof waiting for you.',
      jsonb_build_object('order_id', v_order.id));
  end loop;
end $$;

-- ── Confirmation now supports both direct-payment styles ────────────────
create or replace function public.confirm_manual_payment(
  p_order_id uuid, p_actor uuid, p_note text default null
) returns void language plpgsql security definer set search_path = public as $$
declare v_order public.orders; v_role public.user_role; v_allowed boolean := false;
  v_owner uuid; v_ref text; v_vendor record;
begin
  select role into v_role from public.profiles where id = p_actor;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.payment_method not in ('manual_transfer', 'vendor_direct') then
    raise exception 'This order is not a bank transfer order';
  end if;
  if v_order.payment_status = 'success' then return; end if;

  if v_role = 'admin' then
    v_allowed := true;
  else
    select exists (select 1 from public.order_items where order_id = p_order_id)
       and not exists (
         select 1 from public.order_items oi join public.vendors v on v.id = oi.vendor_id
         where oi.order_id = p_order_id and v.owner_id <> p_actor
       ) into v_allowed;
  end if;
  if not v_allowed then raise exception 'You are not allowed to confirm this payment'; end if;

  v_ref := case when v_order.payment_method = 'vendor_direct' then 'VD-' else 'MAN-' end || v_order.order_number;

  update public.payments set
    status = 'success', amount_kobo = v_order.total_kobo, paid_at = now(),
    gateway_response = left(coalesce(p_note, 'Manual transfer confirmed'), 300)
    where order_id = p_order_id and reference = v_ref;
  if not found then
    insert into public.payments (order_id, provider, reference, amount_kobo, status, paid_at, gateway_response)
    values (p_order_id, case when v_order.payment_method = 'vendor_direct' then 'vendor_direct' else 'opay_manual' end,
      v_ref, v_order.total_kobo, 'success', now(), left(coalesce(p_note, 'Manual transfer confirmed'), 300));
  end if;

  update public.orders set
    payment_status = 'success', status = 'paid',
    payment_confirmed_by = p_actor, payment_confirmed_at = now()
    where id = p_order_id;
  update public.order_items set fulfillment_status = 'paid'
    where order_id = p_order_id and fulfillment_status = 'pending_payment';

  -- Direct vendor payment: the vendor holds the money, so commission is owed.
  if v_order.payment_method = 'vendor_direct' then
    for v_vendor in
      select vendor_id, sum(commission_kobo) as commission
      from public.order_items where order_id = p_order_id group by vendor_id
    loop
      insert into public.commission_charges (vendor_id, order_id, amount_kobo, status)
      values (v_vendor.vendor_id, p_order_id, v_vendor.commission, 'due')
      on conflict (order_id, vendor_id) do nothing;
    end loop;
  end if;

  perform public.send_notification(v_order.customer_id, 'payment', 'Payment confirmed',
    'Your payment for ' || v_order.order_number || ' was confirmed. Thank you.',
    jsonb_build_object('order_id', v_order.id));
  for v_owner in
    select distinct v.owner_id from public.order_items oi join public.vendors v on v.id = oi.vendor_id
    where oi.order_id = p_order_id
  loop
    perform public.send_notification(v_owner, 'sale', 'You have a paid order',
      'Order ' || v_order.order_number || ' is confirmed.',
      jsonb_build_object('order_id', v_order.id));
  end loop;
end $$;

-- ── Rejection supports both styles ──────────────────────────────────────
create or replace function public.reject_manual_payment(
  p_order_id uuid, p_actor uuid, p_reason text
) returns void language plpgsql security definer set search_path = public as $$
declare v_order public.orders; v_role public.user_role; v_ref text;
begin
  select role into v_role from public.profiles where id = p_actor;
  if v_role <> 'admin' then raise exception 'Only JOVAN can reject a transfer'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.payment_status <> 'pending' then raise exception 'This order is not awaiting payment'; end if;

  v_ref := case when v_order.payment_method = 'vendor_direct' then 'VD-' else 'MAN-' end || v_order.order_number;
  update public.payments set status = 'failed', gateway_response = left(coalesce(p_reason, 'Rejected'), 300)
    where order_id = p_order_id and reference = v_ref;
  update public.orders set manual_payment_submitted_at = null, manual_payment_sender = null,
    manual_payment_ref = null, payment_proof_path = null
    where id = p_order_id;
  perform public.send_notification(v_order.customer_id, 'manual_payment',
    'Transfer could not be confirmed', coalesce(p_reason, 'Contact support with your receipt.'),
    jsonb_build_object('order_id', p_order_id));
end $$;

-- ── Expiry respects the deadline and submitted proofs ───────────────────
create or replace function public.expire_pending_orders(p_minutes integer default 30)
returns integer language plpgsql security definer set search_path = public as $$
declare v_row record; v_count integer := 0;
begin
  for v_row in
    select id from public.orders
    where status = 'pending_payment' and payment_status = 'pending'
      and (
        (manual_payment_submitted_at is null and (
           (payment_due_at is not null and payment_due_at < now())
           or (payment_due_at is null and created_at < now() - make_interval(mins => p_minutes))
        ))
        or (manual_payment_submitted_at is not null and manual_payment_submitted_at < now() - interval '24 hours')
      )
  loop
    begin
      perform public.cancel_unpaid_order(v_row.id, 'expired');
      v_count := v_count + 1;
    exception when others then null;
    end;
  end loop;
  return v_count;
end $$;

-- ── Settlement excludes direct vendor payments (vendor already has money) ─
create or replace function public.release_payouts(p_release_after_days integer default 7)
returns integer language plpgsql security definer set search_path = public as $$
declare v_vendor record; v_payout_id uuid; v_count integer := 0;
begin
  for v_vendor in
    select oi.vendor_id, sum(oi.vendor_net_kobo) as total
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where oi.payout_id is null
      and o.payment_status = 'success'
      and o.status in ('delivered', 'completed')
      and o.payment_method <> 'vendor_direct'
      and o.updated_at < now() - make_interval(days => p_release_after_days)
    group by oi.vendor_id
  loop
    insert into public.payouts (vendor_id, amount_kobo, status, period_start, period_end)
    values (v_vendor.vendor_id, v_vendor.total, 'pending', current_date, current_date)
    returning id into v_payout_id;
    update public.order_items oi
      set payout_id = v_payout_id
      from public.orders o
      where o.id = oi.order_id and oi.vendor_id = v_vendor.vendor_id and oi.payout_id is null
        and o.payment_status = 'success' and o.status in ('delivered', 'completed')
        and o.payment_method <> 'vendor_direct'
        and o.updated_at < now() - make_interval(days => p_release_after_days);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- ── Refunds cover both transfer styles ──────────────────────────────────
create or replace function public.refund_manual_payment(
  p_order_id uuid, p_actor uuid, p_amount_kobo bigint default null, p_note text default null
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_order public.orders; v_role public.user_role; v_amount bigint; v_ref text;
begin
  select role into v_role from public.profiles where id = p_actor;
  if v_role <> 'admin' then raise exception 'Only JOVAN can record a manual refund'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.payment_method not in ('manual_transfer', 'vendor_direct') or v_order.payment_status <> 'success' then
    raise exception 'Only a paid bank-transfer order can be refunded here';
  end if;
  v_amount := least(coalesce(p_amount_kobo, v_order.total_kobo), v_order.total_kobo);
  v_ref := case when v_order.payment_method = 'vendor_direct' then 'VD-' else 'MAN-' end || v_order.order_number;
  update public.payments set status = 'refunded',
    gateway_response = left(coalesce(p_note, 'Manual refund recorded'), 300)
    where order_id = p_order_id and reference = v_ref;
  update public.orders set payment_status = 'refunded', status = 'refunded' where id = p_order_id;
  update public.commission_charges set status = 'waived'
    where order_id = p_order_id and status = 'due';
  perform public.send_notification(v_order.customer_id, 'refund', 'Refund recorded',
    'A refund of ' || (v_amount / 100) || ' Naira was recorded for ' || v_order.order_number || '.',
    jsonb_build_object('order_id', p_order_id));
  return v_amount;
end $$;
revoke all on function public.refund_manual_payment(uuid, uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.refund_manual_payment(uuid, uuid, bigint, text) to service_role;

-- ── Privileges ──────────────────────────────────────────────────────────
revoke all on function public.submit_vendor_transfer(uuid, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.submit_vendor_transfer(uuid, uuid, text, text, text, text) to service_role;
revoke all on function public.confirm_manual_payment(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.confirm_manual_payment(uuid, uuid, text) to service_role;
revoke all on function public.reject_manual_payment(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.reject_manual_payment(uuid, uuid, text) to service_role;
revoke all on function public.expire_pending_orders(integer) from public, anon, authenticated;
grant execute on function public.expire_pending_orders(integer) to service_role;
revoke all on function public.release_payouts(integer) from public, anon, authenticated;
grant execute on function public.release_payouts(integer) to service_role;
