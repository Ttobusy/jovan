-- JOVAN: run this now. Project vizfpswulnmctsyxmgno (organization JOVANON).
-- All or nothing: if any line fails, nothing is changed. Safe to run twice.
begin;
do $$ begin
  if to_regclass('public.vendors') is null or to_regclass('public.orders') is null or to_regclass('public.order_items') is null or to_regclass('public.subscriptions') is null or to_regclass('public.platform_settings') is null or to_regclass('public.store_follows') is null or to_regclass('public.wishlists') is null or to_regclass('public.vendor_earnings') is null then
    raise exception 'STOP: this is not the new JOVAN database, or it is missing earlier updates. Nothing was changed.';
  end if;
end $$;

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

-- JOVAN rebuild · store views and lasting store links.
-- Visitors are counted without cookies. "visitor" is a keyed hash that changes
-- every day, so nobody can be followed from one day to the next. No names,
-- accounts or IP addresses are stored.

create table if not exists public.store_views (
  id          bigint generated always as identity primary key,
  vendor_id   uuid not null references public.vendors (id) on delete cascade,
  product_id  uuid references public.products (id) on delete set null,
  visitor     text not null check (length(visitor) between 8 and 64),
  source      text not null default 'direct' check (length(source) <= 20),
  device      text not null default 'phone' check (device in ('phone', 'tablet', 'computer')),
  city        text check (length(city) <= 60),
  created_at  timestamptz not null default now()
);
create index if not exists store_views_vendor_idx on public.store_views (vendor_id, created_at desc);
create index if not exists store_views_time_idx on public.store_views (created_at desc);
alter table public.store_views enable row level security;
revoke all on public.store_views from anon, authenticated;
grant select, insert, delete on public.store_views to service_role;

-- A store that changes its link keeps its old ones working.
create table if not exists public.vendor_old_slugs (
  slug       text primary key,
  vendor_id  uuid not null references public.vendors (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.vendor_old_slugs enable row level security;
revoke all on public.vendor_old_slugs from anon, authenticated;
grant select on public.vendor_old_slugs to service_role;

create or replace function public.keep_old_slug() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.slug is distinct from old.slug then
    insert into public.vendor_old_slugs (slug, vendor_id) values (old.slug, old.id)
      on conflict (slug) do update set vendor_id = excluded.vendor_id, created_at = now();
  end if;
  return new;
end $$;
revoke all on function public.keep_old_slug() from public, anon, authenticated;
drop trigger if exists vendors_keep_old_slug on public.vendors;
create trigger vendors_keep_old_slug after update of slug on public.vendors
  for each row execute function public.keep_old_slug();

/* The link a published store uses now, from any link it has used. */
create or replace function public.find_store(p_slug text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select slug from public.vendors where slug = lower(p_slug) and status = 'published'),
    (select v.slug from public.vendor_old_slugs o join public.vendors v on v.id = o.vendor_id
      where o.slug = lower(p_slug) and v.status = 'published'));
$$;
revoke all on function public.find_store(text) from public;
grant execute on function public.find_store(text) to anon, authenticated, service_role;

/* Written only by the server (api/store.js). Reloads within 30 minutes count once. */
create or replace function public.record_store_view(
  p_vendor uuid, p_product uuid, p_visitor text, p_source text, p_device text, p_city text
) returns boolean language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.store_views where vendor_id = p_vendor and visitor = p_visitor
      and product_id is not distinct from p_product and created_at > now() - interval '30 minutes') then
    return false;
  end if;
  insert into public.store_views (vendor_id, product_id, visitor, source, device, city)
    values (p_vendor, p_product, p_visitor, p_source, p_device, nullif(left(p_city, 60), ''));
  if random() < 0.005 then
    delete from public.store_views where created_at < now() - interval '13 months';
  end if;
  return true;
end $$;
revoke all on function public.record_store_view(uuid, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.record_store_view(uuid, uuid, text, text, text, text) to service_role;

/* Shared by the two functions below. p_vendor null means every store. */
create or replace function public.traffic_summary(p_vendor uuid, p_days integer) returns jsonb
language sql stable security definer set search_path = public as $$
  with bounds as (
    select (now() at time zone 'Africa/Lagos')::date as today, least(greatest(p_days, 1), 365) as n
  ), v as (
    select s.*, (s.created_at at time zone 'Africa/Lagos')::date as d, b.today, b.n
    from public.store_views s cross join bounds b
    where (p_vendor is null or s.vendor_id = p_vendor)
      and s.created_at >= ((b.today - (2 * b.n - 1))::timestamp at time zone 'Africa/Lagos')
  ), cur as (select * from v where d > today - n),
  first_view as (select distinct on (visitor, d) source, device, city from cur order by visitor, d, created_at)
  select jsonb_build_object(
    'since', (select min(created_at) from public.store_views where p_vendor is null or vendor_id = p_vendor),
    'days', coalesce((select jsonb_agg(jsonb_build_object('d', d, 'views', views, 'visitors', visitors) order by d)
      from (select d, count(*) views, count(distinct visitor) visitors from v group by d) x), '[]'),
    'looked', (select count(distinct (visitor, d)) from cur where product_id is not null),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('name', source, 'n', c) order by c desc) from (select source, count(*) c from first_view group by 1) x), '[]'),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('name', device, 'n', c) order by c desc) from (select device, count(*) c from first_view group by 1) x), '[]'),
    'cities', coalesce((select jsonb_agg(jsonb_build_object('name', city, 'n', c) order by c desc) from (select city, count(*) c from first_view where city is not null group by 1 order by 2 desc limit 6) x), '[]'));
$$;
revoke all on function public.traffic_summary(uuid, integer) from public, anon, authenticated;

create or replace function public.vendor_traffic(p_vendor uuid, p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_admin() or exists (select 1 from public.vendors where id = p_vendor and owner_id = auth.uid())) then
    raise exception 'Not your store' using errcode = '42501';
  end if;
  return public.traffic_summary(p_vendor, p_days) || jsonb_build_object(
    'products', coalesce((select jsonb_agg(x) from (select product_id as id, count(*) as views from public.store_views
      where vendor_id = p_vendor and product_id is not null
        and (created_at at time zone 'Africa/Lagos')::date > (now() at time zone 'Africa/Lagos')::date - least(greatest(p_days, 1), 365)
      group by product_id order by 2 desc limit 50) x), '[]'),
    'recent', coalesce((select jsonb_agg(x) from (select s.created_at as at, p.title, s.source, s.device, s.city
      from public.store_views s left join public.products p on p.id = s.product_id
      where s.vendor_id = p_vendor order by s.created_at desc limit 15) x), '[]'),
    'followers', (select count(*) from public.store_follows where vendor_id = p_vendor),
    'saves', (select count(*) from public.wishlists w join public.products p on p.id = w.product_id where p.vendor_id = p_vendor));
end $$;
revoke all on function public.vendor_traffic(uuid, integer) from public, anon;
grant execute on function public.vendor_traffic(uuid, integer) to authenticated;

create or replace function public.admin_traffic(p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admin only' using errcode = '42501'; end if;
  return public.traffic_summary(null, p_days) || jsonb_build_object(
    'stores', coalesce((select jsonb_agg(x) from (select vendor_id as id, count(distinct (visitor, (created_at at time zone 'Africa/Lagos')::date)) as visitors
      from public.store_views where (created_at at time zone 'Africa/Lagos')::date > (now() at time zone 'Africa/Lagos')::date - least(greatest(p_days, 1), 365)
      group by vendor_id order by 2 desc limit 200) x), '[]'));
end $$;
revoke all on function public.admin_traffic(integer) from public, anon;
grant execute on function public.admin_traffic(integer) to authenticated;

-- Earnings count paid orders only. "Unsettled" is money JOVAN still has to pay
-- out, so orders customers paid straight to the store are not part of it.
create or replace view public.vendor_earnings with (security_invoker = true) as
select i.vendor_id,
  sum(i.vendor_net_kobo) filter (where i.payout_id is null and o.payment_method is distinct from 'vendor_direct') as unsettled_kobo,
  sum(i.vendor_net_kobo) as lifetime_kobo,
  count(*) filter (where i.payout_id is null and o.payment_method is distinct from 'vendor_direct') as unsettled_items,
  sum(i.line_total_kobo) as gross_kobo,
  sum(i.commission_kobo) as commission_kobo
from public.order_items i
join public.orders o on o.id = i.order_id
where o.payment_status = 'success'
group by i.vendor_id;

-- JOVAN rebuild · bundles worth their price.

-- 1. A new store cannot give itself a paid plan. (The old guard only covered
--    changes to a store that already existed.) If its owner already has an
--    active bundle, the store starts with it.
create or replace function public.vendors_plan_on_create()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_plan public.plan_tier; v_end timestamptz;
begin
  if auth.uid() is not null and not public.is_admin() then
    new.plan := 'free'; new.featured_until := null;
    new.commission_override_bps := null; new.paystack_subaccount_code := null;
  end if;
  select plan, current_period_end into v_plan, v_end from public.subscriptions
    where account_id = new.owner_id and status = 'active' and current_period_end > now()
    order by current_period_end desc limit 1;
  if found then new.plan := v_plan; new.featured_until := v_end; end if;
  return new;
end $$;
drop trigger if exists vendors_plan_on_create on public.vendors;
create trigger vendors_plan_on_create before insert on public.vendors
  for each row execute function public.vendors_plan_on_create();

-- 2. Pro is placed for its whole month, not 14 days.
create or replace function public.activate_subscription(p_id uuid, p_actor uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v public.subscriptions; v_end timestamptz; v_owner uuid; v_role public.user_role;
begin
  select role into v_role from public.profiles where id = p_actor;
  if v_role is distinct from 'admin' then raise exception 'Only JOVAN can activate a bundle'; end if;
  select * into v from public.subscriptions where id = p_id for update;
  if not found then raise exception 'Bundle request not found'; end if;
  if v.status = 'active' then return; end if;
  if v.status not in ('pending', 'past_due', 'expired') then raise exception 'This bundle cannot be activated'; end if;

  v_end := now() + case when v.plan = 'pro' then interval '1 month' else interval '30 days' end;
  v_owner := coalesce(v.account_id, (select owner_id from public.vendors where id = v.vendor_id));

  update public.subscriptions set
    status = 'active', starts_at = now(), current_period_start = now(),
    current_period_end = v_end, last_reminder_at = null
    where id = p_id;

  update public.vendors set plan = v.plan, featured_until = greatest(coalesce(featured_until, now()), v_end)
    where owner_id = v_owner;

  perform public.send_notification(v_owner, 'bundle', 'Your ' || v.plan || ' bundle is active',
    'Your benefits are on until ' || to_char(v_end, 'DD Mon YYYY') || '.',
    jsonb_build_object('subscription_id', p_id));
end $$;
revoke all on function public.activate_subscription(uuid, uuid) from public, anon, authenticated;
grant execute on function public.activate_subscription(uuid, uuid) to service_role;

update public.vendors v set featured_until = greatest(coalesce(v.featured_until, now()), s.current_period_end)
  from public.subscriptions s
  where s.status = 'active' and s.current_period_end > now() and (s.account_id = v.owner_id or s.vendor_id = v.id);

-- 5. A customer can open a store. The guard on roles also stopped the site's own
--    step that turns a customer into a vendor. A role may change only when it
--    matches whether the account owns a store; admin is never reachable this way.
create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() and new.role is distinct from old.role then
    if not (old.role in ('customer', 'vendor') and new.role in ('customer', 'vendor')
        and (new.role = 'vendor') = exists (select 1 from public.vendors where owner_id = new.id)) then
      raise exception 'Account role cannot be changed here';
    end if;
  end if;
  return new;
end $$;
commit;

select 'JOVAN update 1 is done' as result;
