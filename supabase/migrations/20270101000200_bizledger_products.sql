-- JOVAN rebuild · 0029 · show a store's products in its BizLedger books
-- Adding, editing, unlisting or deleting a product marks it here, and the
-- server sends it. Does nothing for stores that have not connected.

create table if not exists public.bizledger_listings (
  vendor_id   uuid not null,                   -- no foreign keys: a deleted product still has to be reported
  product_id  uuid not null,
  version     bigint not null default (extract(epoch from clock_timestamp()) * 1000000)::bigint,
  status      text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts    integer not null default 0,
  next_try_at timestamptz not null default now(),
  last_error  text,
  primary key (vendor_id, product_id)
);
create index if not exists bizledger_listings_due on public.bizledger_listings (next_try_at) where status = 'pending';
alter table public.bizledger_listings enable row level security;
revoke all on public.bizledger_listings from public, anon, authenticated;
grant all on public.bizledger_listings to service_role;

create or replace function public.queue_bizledger_listing()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_row public.products;
begin
  if tg_op = 'DELETE' then v_row := old; else v_row := new; end if;
  insert into public.bizledger_listings as q (vendor_id, product_id)
  select v_row.vendor_id, v_row.id from public.bizledger_links l where l.vendor_id = v_row.vendor_id
  on conflict (vendor_id, product_id) do update
    set version = greatest(excluded.version, q.version + 1), status = 'pending', attempts = 0, next_try_at = now(), last_error = null;
  return null;
exception when others then
  raise warning 'bizledger listing: %', sqlerrm; -- must never stop a seller or a checkout
  return null;
end $$;
drop trigger if exists products_queue_bizledger on public.products;
create trigger products_queue_bizledger
  after insert or delete or update of title, description, price_kobo, compare_at_kobo, stock, status, images, kind, category_id, custom_category
  on public.products for each row execute function public.queue_bizledger_listing();

-- Connecting, or connecting again, sends the whole catalogue.
create or replace function public.queue_bizledger_catalogue()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.bizledger_listings as q (vendor_id, product_id)
  select p.vendor_id, p.id from public.products p where p.vendor_id = new.vendor_id
  on conflict (vendor_id, product_id) do update
    set version = greatest(excluded.version, q.version + 1), status = 'pending', attempts = 0, next_try_at = now(), last_error = null;
  return null;
end $$;
drop trigger if exists bizledger_links_queue_catalogue on public.bizledger_links;
create trigger bizledger_links_queue_catalogue after insert or update of key_cipher on public.bizledger_links
  for each row execute function public.queue_bizledger_catalogue();

-- Stores that are already connected.
insert into public.bizledger_listings (vendor_id, product_id)
select p.vendor_id, p.id from public.products p join public.bizledger_links l on l.vendor_id = p.vendor_id
on conflict do nothing;

create or replace function public.claim_bizledger_listings(p_vendor uuid default null, p_limit integer default 100)
returns setof public.bizledger_listings
language sql security definer set search_path = public as $$
  update public.bizledger_listings q set attempts = q.attempts + 1, next_try_at = now() + interval '2 minutes'
  from (
    select b.vendor_id, b.product_id from public.bizledger_listings b
    join public.bizledger_links l on l.vendor_id = b.vendor_id and l.status = 'on'
    where b.status = 'pending' and b.next_try_at <= now() and (p_vendor is null or b.vendor_id = p_vendor)
    order by b.version limit p_limit
    for update of b skip locked) due
  where q.vendor_id = due.vendor_id and q.product_id = due.product_id
  returning q.*;
$$;

-- Records how sending went. A product changed in the meantime stays waiting.
create or replace function public.finish_bizledger_listings(p_vendor uuid, p_rows jsonb)
returns void language sql security definer set search_path = public as $$
  update public.bizledger_listings q
  set status = r.status, last_error = r.error, attempts = coalesce(r.attempts, q.attempts), next_try_at = coalesce(r.next_try_at, q.next_try_at)
  from jsonb_to_recordset(p_rows) as r(product_id uuid, version bigint, status text, error text, attempts integer, next_try_at timestamptz)
  where q.vendor_id = p_vendor and q.product_id = r.product_id and q.version = r.version;
$$;
revoke all on function public.queue_bizledger_listing(), public.queue_bizledger_catalogue(),
  public.claim_bizledger_listings(uuid, integer), public.finish_bizledger_listings(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.claim_bizledger_listings(uuid, integer), public.finish_bizledger_listings(uuid, jsonb) to service_role;

-- A seller could not delete a product that had ever been ordered: clearing the
-- order's link to it was refused here. It is allowed only once the product is gone.
create or replace function public.protect_order_item_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.order_id is distinct from old.order_id
       or new.vendor_id is distinct from old.vendor_id
       or (new.product_id is distinct from old.product_id
           and not (new.product_id is null and not exists (select 1 from public.products p where p.id = old.product_id)))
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

-- Running the store from BizLedger. Connecting shares a secret with the seller's
-- BizLedger, which signs a pass for its owner. A pass works once, for a minute.
alter table public.bizledger_links add column if not exists store_secret text; -- encrypted by the server
create table if not exists public.bizledger_passes (
  nonce      text primary key,
  expires_at timestamptz not null
);
alter table public.bizledger_passes enable row level security;
revoke all on public.bizledger_passes from public, anon, authenticated;
grant all on public.bizledger_passes to service_role;
