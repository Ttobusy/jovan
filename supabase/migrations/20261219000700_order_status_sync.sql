-- JOVAN rebuild · 0007 · keep order status in step with its items
-- Without this, an order stays "paid" even after every item is delivered, so
-- settlement release would never find it.

create or replace function public.sync_order_status()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_min public.order_status;
begin
  select min(fulfillment_status) into v_min
  from public.order_items
  where order_id = new.order_id
    and fulfillment_status in ('paid', 'processing', 'shipped', 'delivered');

  update public.orders
    set status = coalesce(v_min, 'paid')
    where id = new.order_id
      and status in ('paid', 'processing', 'shipped', 'delivered');

  return new;
end $$;

create trigger order_items_sync_order_status
  after update of fulfillment_status on public.order_items
  for each row
  when (old.fulfillment_status is distinct from new.fulfillment_status)
  execute function public.sync_order_status();

-- Backfill orders that already have delivered items.
update public.orders o set status = sub.min_status
from (
  select order_id, min(fulfillment_status) as min_status
  from public.order_items
  where fulfillment_status in ('paid', 'processing', 'shipped', 'delivered')
  group by order_id
) sub
where o.id = sub.order_id
  and o.status in ('paid', 'processing', 'shipped', 'delivered')
  and o.status is distinct from sub.min_status;
