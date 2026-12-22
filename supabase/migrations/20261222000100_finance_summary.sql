-- JOVAN rebuild · 0023 · one money summary for the admin panel and BizLedger
-- Aggregate money only, admin-only, checked on the server.

create or replace function public.admin_finance_summary()
returns table (
  paid_orders_kobo bigint,
  commission_earned_kobo bigint,
  vendor_net_kobo bigint,
  payouts_paid_kobo bigint,
  payouts_pending_kobo bigint,
  commission_due_kobo bigint,
  commission_paid_kobo bigint,
  bundle_revenue_kobo bigint,
  pending_transfers_kobo bigint,
  refunded_kobo bigint
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;
  return query
  select
    coalesce((select sum(total_kobo) from public.orders where payment_status = 'success'), 0)::bigint,
    coalesce((select sum(oi.commission_kobo) from public.order_items oi join public.orders o on o.id = oi.order_id where o.payment_status = 'success'), 0)::bigint,
    coalesce((select sum(oi.vendor_net_kobo) from public.order_items oi join public.orders o on o.id = oi.order_id where o.payment_status = 'success'), 0)::bigint,
    coalesce((select sum(amount_kobo) from public.payouts where status = 'paid'), 0)::bigint,
    coalesce((select sum(amount_kobo) from public.payouts where status in ('pending', 'processing')), 0)::bigint,
    coalesce((select sum(amount_kobo) from public.commission_charges where status = 'due'), 0)::bigint,
    coalesce((select sum(amount_kobo) from public.commission_charges where status = 'paid'), 0)::bigint,
    coalesce((select sum(amount_kobo) from public.subscriptions where account_id is not null and status = 'active'), 0)::bigint,
    coalesce((select sum(total_kobo) from public.orders where payment_status = 'pending' and manual_payment_submitted_at is not null), 0)::bigint,
    coalesce((select sum(total_kobo) from public.orders where payment_status = 'refunded'), 0)::bigint;
end $$;

revoke all on function public.admin_finance_summary() from public, anon;
grant execute on function public.admin_finance_summary() to authenticated;
