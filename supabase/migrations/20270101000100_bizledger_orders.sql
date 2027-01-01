-- JOVAN rebuild · 0028 · send a store's paid orders to its BizLedger books
-- A store owner pastes a key from BizLedger in Settings. From then on each
-- order that is paid or refunded is queued here, and the server sends it.
-- Changes no existing order. Does nothing for stores that have not connected.

alter table public.orders add column if not exists refunded_kobo bigint check (refunded_kobo >= 0);

create table if not exists public.bizledger_links (
  vendor_id     uuid primary key references public.vendors (id) on delete cascade,
  key_cipher    text not null,                 -- encrypted by the server
  business_name text not null,
  status        text not null default 'on' check (status in ('on', 'key_rejected')),
  connected_at  timestamptz not null default now(),
  last_sent_at  timestamptz
);

create table if not exists public.bizledger_events (
  id          bigint generated always as identity primary key,
  vendor_id   uuid not null references public.vendors (id) on delete cascade,
  order_id    uuid not null references public.orders (id) on delete cascade,
  event       text not null check (event in ('paid', 'refunded')),
  status      text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts    integer not null default 0,
  next_try_at timestamptz not null default now(),
  last_error  text,
  created_at  timestamptz not null default now(),
  unique (vendor_id, order_id, event)
);
create index if not exists bizledger_events_due on public.bizledger_events (next_try_at) where status = 'pending';

-- Server only: no policies, and no access for browsers.
alter table public.bizledger_links  enable row level security;
alter table public.bizledger_events enable row level security;
revoke all on public.bizledger_links, public.bizledger_events from public, anon, authenticated;
grant all on public.bizledger_links, public.bizledger_events to service_role;

-- Every way an order can be paid or refunded ends in this one column changing.
create or replace function public.queue_bizledger_event()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.payment_status = 'success' then
    insert into public.bizledger_events (vendor_id, order_id, event)
    select distinct oi.vendor_id, new.id, 'paid'
    from public.order_items oi join public.bizledger_links l on l.vendor_id = oi.vendor_id
    where oi.order_id = new.id
    on conflict (vendor_id, order_id, event) do nothing;
  else
    -- Only orders that were queued when paid. Older ones are not in BizLedger.
    insert into public.bizledger_events (vendor_id, order_id, event)
    select e.vendor_id, new.id, 'refunded'
    from public.bizledger_events e join public.bizledger_links l on l.vendor_id = e.vendor_id
    where e.order_id = new.id and e.event = 'paid'
    on conflict (vendor_id, order_id, event) do nothing;
  end if;
  return null;
exception when others then
  raise warning 'bizledger queue: %', sqlerrm; -- bookkeeping must never stop a payment
  return null;
end $$;
drop trigger if exists orders_queue_bizledger on public.orders;
create trigger orders_queue_bizledger after update of payment_status on public.orders
  for each row
  when (old.payment_status is distinct from new.payment_status and new.payment_status in ('success', 'refunded'))
  execute function public.queue_bizledger_event();

-- Hands out due events. Two requests at once never get the same one, and a
-- refund waits until its order has gone.
create or replace function public.claim_bizledger_events(p_vendor uuid default null, p_limit integer default 10)
returns setof public.bizledger_events
language sql security definer set search_path = public as $$
  update public.bizledger_events set attempts = attempts + 1, next_try_at = now() + interval '2 minutes'
  where id in (
    select e.id from public.bizledger_events e
    join public.bizledger_links l on l.vendor_id = e.vendor_id and l.status = 'on'
    where e.status = 'pending' and e.next_try_at <= now()
      and (p_vendor is null or e.vendor_id = p_vendor)
      and (e.event = 'paid' or not exists (
        select 1 from public.bizledger_events p
        where p.vendor_id = e.vendor_id and p.order_id = e.order_id and p.event = 'paid' and p.status = 'pending'))
    order by e.id limit p_limit
    for update of e skip locked)
  returning *;
$$;
revoke all on function public.queue_bizledger_event() from public, anon, authenticated;
revoke all on function public.claim_bizledger_events(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_bizledger_events(uuid, integer) to service_role;
