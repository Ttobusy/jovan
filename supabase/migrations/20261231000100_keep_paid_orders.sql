-- JOVAN rebuild · 0025 · never cancel an order whose buyer has sent proof
-- Before: a transfer nobody confirmed within 24 hours was cancelled, even if
-- the buyer had paid. Now it stays open and JOVAN and the store are told once.
-- Orders with no proof still expire as before. Changes no existing order.

alter table public.orders
  add column if not exists payment_overdue_notified_at timestamptz;

create or replace function public.expire_pending_orders(p_minutes integer default 30)
returns integer language plpgsql security definer set search_path = public as $$
declare v_row record; v_count integer := 0;
begin
  for v_row in
    select id from public.orders
    where status = 'pending_payment' and payment_status = 'pending'
      and manual_payment_submitted_at is null
      and (
        (payment_due_at is not null and payment_due_at < now())
        or (payment_due_at is null and created_at < now() - make_interval(mins => p_minutes))
      )
  loop
    begin
      perform public.cancel_unpaid_order(v_row.id, 'expired');
      v_count := v_count + 1;
    exception when others then null;
    end;
  end loop;

  -- One reminder per submission: a new proof after a rejection counts again.
  for v_row in
    update public.orders
      set payment_overdue_notified_at = now()
      where status = 'pending_payment' and payment_status = 'pending'
        and manual_payment_submitted_at < now() - interval '24 hours'
        and (payment_overdue_notified_at is null or payment_overdue_notified_at < manual_payment_submitted_at)
      returning id, order_number
  loop
    perform public.send_notification(t.user_id, 'manual_payment', 'A transfer needs checking',
      'Order ' || v_row.order_number || ' has had payment proof for over 24 hours and nobody has confirmed it.',
      jsonb_build_object('order_id', v_row.id))
    from (
      select p.id as user_id from public.profiles p where p.role = 'admin'
      union
      select v.owner_id from public.order_items oi join public.vendors v on v.id = oi.vendor_id
        where oi.order_id = v_row.id
    ) t;
  end loop;
  return v_count;
end $$;
revoke all on function public.expire_pending_orders(integer) from public, anon, authenticated;
grant execute on function public.expire_pending_orders(integer) to service_role;
