-- JOVAN rebuild · 0005 · manual bank transfer + platform payment details
-- Customers may pay by transfer into the JOVAN collection account. An order is
-- only marked paid after a vendor (single-store order) or an admin confirms it.

-- ── Order fields ───────────────────────────────────────────────────────────
alter table public.orders
  add column payment_method text not null default 'paystack'
    check (payment_method in ('paystack', 'manual_transfer')),
  add column manual_payment_submitted_at timestamptz,
  add column manual_payment_sender text,
  add column manual_payment_ref text,
  add column payment_confirmed_by uuid references public.profiles (id) on delete set null,
  add column payment_confirmed_at timestamptz;

-- Items must not look "paid" before the money is confirmed.
alter table public.order_items alter column fulfillment_status set default 'pending_payment';
update public.order_items oi set fulfillment_status = 'pending_payment'
  from public.orders o where o.id = oi.order_id and o.payment_status = 'pending';

-- ── Public payment details ────────────────────────────────────────────────
insert into public.platform_settings (key, value) values (
  'payment_details',
  '{"bank_name":"Opay","account_number":"08144438584","account_name":"JOVAN","instructions":"Transfer the exact order total, then submit the sender name and transfer reference on your order page. Your order stays pending until JOVAN confirms the payment."}'::jsonb
) on conflict (key) do nothing;

drop policy if exists settings_public_read on public.platform_settings;
create policy settings_public_read on public.platform_settings for select
  using (key in ('public_site', 'pricing', 'commission_notice', 'legal_links', 'payment_details'));

-- ── Customer submits their transfer details ───────────────────────────────
create or replace function public.submit_manual_payment(
  p_order_id uuid, p_customer_id uuid, p_sender_name text,
  p_transfer_reference text, p_note text default null
) returns void language plpgsql security definer set search_path = public as $$
declare v_order public.orders; v_admin uuid;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.customer_id is distinct from p_customer_id then raise exception 'This order is not yours'; end if;
  if v_order.payment_method <> 'manual_transfer' then raise exception 'This order is not a bank transfer order'; end if;
  if v_order.payment_status <> 'pending' then raise exception 'This order is not awaiting payment'; end if;
  if length(trim(coalesce(p_sender_name, ''))) < 2 then raise exception 'Enter the name on the transfer'; end if;
  if length(trim(coalesce(p_transfer_reference, ''))) < 3 then raise exception 'Enter the transfer reference'; end if;

  update public.orders set
    manual_payment_submitted_at = now(),
    manual_payment_sender = left(trim(p_sender_name), 100),
    manual_payment_ref = left(trim(p_transfer_reference), 80)
    where id = p_order_id;

  insert into public.payments (order_id, provider, reference, amount_kobo, status, raw)
  values (v_order.id, 'opay_manual', 'MAN-' || v_order.order_number, v_order.total_kobo, 'pending',
    jsonb_build_object('sender_name', p_sender_name, 'transfer_reference', p_transfer_reference,
                       'note', left(coalesce(p_note, ''), 500), 'submitted_at', now()))
  on conflict (reference) do update
    set raw = excluded.raw, status = 'pending', updated_at = now();

  for v_admin in select id from public.profiles where role = 'admin' loop
    perform public.send_notification(v_admin, 'manual_payment', 'A transfer needs confirming',
      'Order ' || v_order.order_number || ' was submitted as a bank transfer.',
      jsonb_build_object('order_id', v_order.id));
  end loop;
end $$;

-- ── Vendor/admin confirms the money arrived ───────────────────────────────
create or replace function public.confirm_manual_payment(
  p_order_id uuid, p_actor uuid, p_note text default null
) returns void language plpgsql security definer set search_path = public as $$
declare v_order public.orders; v_role public.user_role; v_allowed boolean := false; v_owner uuid;
begin
  select role into v_role from public.profiles where id = p_actor;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.payment_method <> 'manual_transfer' then raise exception 'This order is not a bank transfer order'; end if;
  if v_order.payment_status = 'success' then return; end if;

  if v_role = 'admin' then
    v_allowed := true;
  else
    -- A vendor may confirm only when every line in the order is theirs.
    select exists (select 1 from public.order_items where order_id = p_order_id)
       and not exists (
         select 1 from public.order_items oi
         join public.vendors v on v.id = oi.vendor_id
         where oi.order_id = p_order_id and v.owner_id <> p_actor
       ) into v_allowed;
  end if;
  if not v_allowed then raise exception 'You are not allowed to confirm this payment'; end if;

  update public.payments set
    status = 'success', amount_kobo = v_order.total_kobo, paid_at = now(),
    gateway_response = left(coalesce(p_note, 'Manual transfer confirmed'), 300)
    where order_id = p_order_id and reference = 'MAN-' || v_order.order_number;
  if not found then
    insert into public.payments (order_id, provider, reference, amount_kobo, status, paid_at, gateway_response)
    values (p_order_id, 'opay_manual', 'MAN-' || v_order.order_number, v_order.total_kobo, 'success', now(),
      left(coalesce(p_note, 'Manual transfer confirmed'), 300));
  end if;

  update public.orders set
    payment_status = 'success', status = 'paid',
    payment_confirmed_by = p_actor, payment_confirmed_at = now()
    where id = p_order_id;
  update public.order_items set fulfillment_status = 'paid'
    where order_id = p_order_id and fulfillment_status = 'pending_payment';

  perform public.send_notification(v_order.customer_id, 'payment', 'Payment confirmed',
    'Your transfer for ' || v_order.order_number || ' was confirmed. Thank you.',
    jsonb_build_object('order_id', v_order.id));
  for v_owner in
    select distinct v.owner_id from public.order_items oi join public.vendors v on v.id = oi.vendor_id
    where oi.order_id = p_order_id
  loop
    perform public.send_notification(v_owner, 'sale', 'You have a paid order',
      'Order ' || v_order.order_number || ' is paid and ready to fulfil.',
      jsonb_build_object('order_id', v_order.id));
  end loop;
end $$;

-- ── Admin rejects an unconfirmed transfer ─────────────────────────────────
create or replace function public.reject_manual_payment(
  p_order_id uuid, p_actor uuid, p_reason text
) returns void language plpgsql security definer set search_path = public as $$
declare v_order public.orders; v_role public.user_role;
begin
  select role into v_role from public.profiles where id = p_actor;
  if v_role <> 'admin' then raise exception 'Only JOVAN can reject a transfer'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.payment_status <> 'pending' then raise exception 'This order is not awaiting payment'; end if;

  update public.payments set status = 'failed', gateway_response = left(coalesce(p_reason, 'Rejected'), 300)
    where order_id = p_order_id and reference = 'MAN-' || v_order.order_number;
  update public.orders set manual_payment_submitted_at = null, manual_payment_sender = null, manual_payment_ref = null
    where id = p_order_id;
  perform public.send_notification(v_order.customer_id, 'manual_payment',
    'Transfer could not be confirmed', coalesce(p_reason, 'Contact support with your receipt.'),
    jsonb_build_object('order_id', p_order_id));
end $$;

-- ── Privileges: server only ───────────────────────────────────────────────
revoke all on function public.submit_manual_payment(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.confirm_manual_payment(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.reject_manual_payment(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.submit_manual_payment(uuid, uuid, text, text, text) to service_role;
grant execute on function public.confirm_manual_payment(uuid, uuid, text) to service_role;
grant execute on function public.reject_manual_payment(uuid, uuid, text) to service_role;
