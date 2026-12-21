-- JOVAN rebuild · 0021 · show vendors what they made after commission

create or replace view public.vendor_earnings with (security_invoker = true) as
select vendor_id,
  sum(vendor_net_kobo) filter (where payout_id is null) as unsettled_kobo,
  sum(vendor_net_kobo) as lifetime_kobo,
  count(*) filter (where payout_id is null) as unsettled_items,
  sum(line_total_kobo) as gross_kobo,
  sum(commission_kobo) as commission_kobo
from public.order_items
group by vendor_id;
