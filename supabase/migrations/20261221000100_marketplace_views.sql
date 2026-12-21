-- JOVAN rebuild · 0011 · marketplace home: real ratings, popularity, saved items

-- Average rating from PUBLISHED reviews only (no invented numbers).
create or replace view public.product_ratings with (security_invoker = true) as
  select product_id, round(avg(rating)::numeric, 1) as average, count(*)::int as count
  from public.reviews where status = 'published' group by product_id;
grant select on public.product_ratings to anon, authenticated;

-- Sold counts from PAID order items. Aggregate only: product id and quantity.
-- The view runs with its owner's rights on purpose, because order_items are
-- private; nothing but the aggregate is exposed.
create or replace view public.product_popularity as
  select oi.product_id, sum(oi.quantity)::int as sold
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where o.payment_status = 'success'
  group by oi.product_id;
comment on view public.product_popularity is 'Aggregate paid quantities only. No customer or order data is exposed.';
grant select on public.product_popularity to anon, authenticated;

-- Saved products (the heart). Customers own their rows.
create table if not exists public.wishlists (
  customer_id uuid not null references public.profiles (id) on delete cascade,
  product_id  uuid not null references public.products (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (customer_id, product_id)
);
alter table public.wishlists enable row level security;
drop policy if exists wishlists_own on public.wishlists;
drop policy if exists wishlists_admin_read on public.wishlists;
create policy wishlists_own on public.wishlists for all
  using (customer_id = auth.uid()) with check (customer_id = auth.uid());
create policy wishlists_admin_read on public.wishlists for select using (public.is_admin());
grant select, insert, delete on public.wishlists to authenticated;
grant all on public.wishlists to service_role;
