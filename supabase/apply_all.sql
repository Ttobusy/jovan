-- JOVAN rebuild - one-shot database setup for the Supabase SQL Editor.
-- Run this ONCE on a fresh project. It is wrapped in a transaction:
-- if anything fails, nothing is applied.
begin;

-- ===== 20261219000100_init.sql =====
-- JOVAN rebuild · 0001 · core schema
-- Postgres 15+ (Supabase). All money is stored as integer kobo (1 NGN = 100 kobo).
-- Never store card data, Paystack secrets, or raw bank account numbers in these tables.

create extension if not exists pgcrypto;

-- ── Enums ────────────────────────────────────────────────────────────────────
create type public.user_role        as enum ('customer', 'vendor', 'admin');
create type public.vendor_status    as enum ('draft', 'pending', 'published', 'suspended');
create type public.product_status   as enum ('draft', 'active', 'archived');
create type public.order_status     as enum ('pending_payment', 'paid', 'processing', 'shipped', 'delivered', 'completed', 'cancelled', 'refunded');
create type public.payment_status   as enum ('pending', 'success', 'failed', 'abandoned', 'refunded');
create type public.payout_status    as enum ('pending', 'processing', 'paid', 'failed', 'reversed');
create type public.plan_tier        as enum ('free', 'pro', 'featured');
create type public.subscription_status as enum ('active', 'past_due', 'cancelled', 'expired');
create type public.review_status    as enum ('pending', 'published', 'rejected');
create type public.ai_status        as enum ('draft', 'generated', 'published');
create type public.ticket_status    as enum ('open', 'in_progress', 'resolved', 'closed');

-- ── Utilities ────────────────────────────────────────────────────────────────
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ── Accounts ────────────────────────────────────────────────────────────────
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  role        public.user_role not null default 'customer',
  full_name   text,
  phone       text,
  avatar_url  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
comment on table public.profiles is 'One row per Supabase auth user. role gates vendor/admin workspaces.';

-- ── Platform settings (public whitelist is enforced by RLS) ──────────────────
create table public.platform_settings (
  key        text primary key,
  value      jsonb not null,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ── Catalog taxonomy ─────────────────────────────────────────────────────────
create table public.categories (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique,
  name           text not null,
  parent_id      uuid references public.categories (id) on delete set null,
  commission_bps integer not null default 1500 check (commission_bps between 0 and 10000),
  position       integer not null default 0,
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);

-- ── Vendors ─────────────────────────────────────────────────────────────────
create table public.vendors (
  id                     uuid primary key default gen_random_uuid(),
  owner_id               uuid not null unique references public.profiles (id) on delete cascade,
  slug                   text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$'),
  name                   text not null,
  tagline                text,
  about                  text,
  category_id            uuid references public.categories (id) on delete set null,
  logo_url               text,
  banner_url             text,
  theme                  jsonb not null default '{"preset":"paper"}'::jsonb,
  status                 public.vendor_status not null default 'draft',
  plan                   public.plan_tier not null default 'free',
  featured_until         timestamptz,
  commission_override_bps integer check (commission_override_bps between 0 and 10000),
  delivery_fee_kobo      bigint not null default 0 check (delivery_fee_kobo >= 0),
  free_delivery_threshold_kobo bigint check (free_delivery_threshold_kobo >= 0),
  paystack_subaccount_code text,
  published_at           timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
comment on column public.vendors.theme is 'Storefront builder output (tokens, sections, copy). Validated against a schema in the app.';
comment on column public.vendors.paystack_subaccount_code is 'Paystack subaccount (split payments). Bank details live at Paystack, never here.';

-- Payout destination, kept minimal: masked metadata only.
create table public.vendor_payout_accounts (
  vendor_id              uuid primary key references public.vendors (id) on delete cascade,
  bank_name              text not null,
  account_last4          text not null check (account_last4 ~ '^[0-9]{4}$'),
  account_name           text not null,
  paystack_recipient_code text,
  updated_at             timestamptz not null default now()
);

-- ── Products ────────────────────────────────────────────────────────────────
create table public.products (
  id             uuid primary key default gen_random_uuid(),
  vendor_id      uuid not null references public.vendors (id) on delete cascade,
  category_id    uuid references public.categories (id) on delete set null,
  slug           text not null,
  title          text not null,
  description    text,
  price_kobo     bigint not null check (price_kobo >= 0),
  compare_at_kobo bigint check (compare_at_kobo >= 0),
  currency       char(3) not null default 'NGN',
  stock          integer not null default 0 check (stock >= 0),
  status         public.product_status not null default 'draft',
  images         jsonb not null default '[]'::jsonb,
  metadata       jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (vendor_id, slug)
);
create index products_vendor_idx on public.products (vendor_id, status);
create index products_public_idx on public.products (status, category_id) where status = 'active';

-- ── Orders ──────────────────────────────────────────────────────────────────
create table public.orders (
  id               uuid primary key default gen_random_uuid(),
  order_number     text not null unique,
  customer_id      uuid references public.profiles (id) on delete set null,
  customer_email   text not null,
  customer_name    text,
  customer_phone   text,
  delivery_address jsonb,
  subtotal_kobo    bigint not null check (subtotal_kobo >= 0),
  delivery_kobo    bigint not null default 0 check (delivery_kobo >= 0),
  discount_kobo    bigint not null default 0 check (discount_kobo >= 0),
  total_kobo       bigint not null check (total_kobo >= 0),
  currency         char(3) not null default 'NGN',
  status           public.order_status not null default 'pending_payment',
  payment_status   public.payment_status not null default 'pending',
  paystack_reference text unique,
  discount_code    text,
  notes            text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (subtotal_kobo + delivery_kobo - discount_kobo = total_kobo)
);
create index orders_customer_idx on public.orders (customer_id, created_at desc);
create index orders_reference_idx on public.orders (paystack_reference);

create table public.order_items (
  id                uuid primary key default gen_random_uuid(),
  order_id          uuid not null references public.orders (id) on delete cascade,
  product_id        uuid references public.products (id) on delete set null,
  vendor_id         uuid references public.vendors (id) on delete set null,
  title_snapshot    text not null,
  image_snapshot    text,
  unit_price_kobo   bigint not null check (unit_price_kobo >= 0),
  quantity          integer not null check (quantity > 0),
  line_total_kobo   bigint not null check (line_total_kobo >= 0),
  commission_bps    integer not null check (commission_bps between 0 and 10000),
  commission_kobo   bigint not null check (commission_kobo >= 0),
  vendor_net_kobo   bigint not null check (vendor_net_kobo >= 0),
  fulfillment_status public.order_status not null default 'paid',
  payout_id         uuid,
  created_at        timestamptz not null default now(),
  check (commission_kobo + vendor_net_kobo = line_total_kobo)
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_vendor_idx on public.order_items (vendor_id, fulfillment_status);

-- ── Payments ───────────────────────────────────────────────────────────────
create table public.payments (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders (id) on delete restrict,
  provider         text not null default 'paystack',
  reference        text not null unique,
  amount_kobo      bigint not null check (amount_kobo >= 0),
  status           public.payment_status not null default 'pending',
  channel          text,
  gateway_response text,
  paid_at          timestamptz,
  raw              jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index payments_order_idx on public.payments (order_id);

-- Raw webhook inbox: idempotency + audit. Service-role only.
create table public.paystack_events (
  id           bigint generated always as identity primary key,
  event_key    text not null unique,
  event        text not null,
  reference    text,
  payload      jsonb not null,
  processed    boolean not null default false,
  processed_at timestamptz,
  error        text,
  created_at   timestamptz not null default now()
);

-- ── Payouts ────────────────────────────────────────────────────────────────
create table public.payouts (
  id                     uuid primary key default gen_random_uuid(),
  vendor_id              uuid not null references public.vendors (id) on delete restrict,
  amount_kobo            bigint not null check (amount_kobo > 0),
  status                 public.payout_status not null default 'pending',
  paystack_transfer_code text,
  paystack_recipient_code text,
  period_start           date,
  period_end             date,
  failure_reason         text,
  processed_at           timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create index payouts_vendor_idx on public.payouts (vendor_id, status);

alter table public.order_items
  add constraint order_items_payout_fk foreign key (payout_id) references public.payouts (id) on delete set null;

-- ── Monetization: plans, subscriptions, featured placement ──────────────────
create table public.subscriptions (
  id                  uuid primary key default gen_random_uuid(),
  vendor_id           uuid not null references public.vendors (id) on delete cascade,
  plan                public.plan_tier not null check (plan in ('pro', 'featured')),
  status              public.subscription_status not null default 'active',
  amount_kobo         bigint not null check (amount_kobo >= 0),
  paystack_reference  text unique,
  current_period_start timestamptz not null default now(),
  current_period_end   timestamptz not null,
  cancel_at_period_end boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index subscriptions_vendor_idx on public.subscriptions (vendor_id, status);

create table public.featured_placements (
  id                uuid primary key default gen_random_uuid(),
  vendor_id         uuid not null references public.vendors (id) on delete cascade,
  product_id        uuid references public.products (id) on delete cascade,
  starts_at         timestamptz not null default now(),
  ends_at           timestamptz not null,
  amount_kobo       bigint not null check (amount_kobo >= 0),
  payment_reference text unique,
  active            boolean not null default true,
  created_at        timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table public.discount_codes (
  code        text primary key,
  kind        text not null check (kind in ('percent', 'fixed')),
  value       integer not null check (value > 0),
  vendor_id   uuid references public.vendors (id) on delete cascade,
  max_uses    integer,
  uses        integer not null default 0,
  starts_at   timestamptz not null default now(),
  ends_at     timestamptz,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ── AI Studio ─────────────────────────────────────────────────────────────
create table public.ai_sessions (
  id          uuid primary key default gen_random_uuid(),
  vendor_id   uuid not null references public.vendors (id) on delete cascade,
  created_by  uuid references public.profiles (id) on delete set null,
  prompt      text not null,
  template    text,
  draft       jsonb not null default '{}'::jsonb,
  status      public.ai_status not null default 'draft',
  tokens_used integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.ai_usage (
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  period    date not null,
  used      integer not null default 0,
  limit_count integer not null default 5,
  primary key (vendor_id, period)
);

create table public.storefront_versions (
  id         uuid primary key default gen_random_uuid(),
  vendor_id  uuid not null references public.vendors (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  source     text not null default 'manual' check (source in ('manual', 'ai', 'restore')),
  snapshot   jsonb not null,
  created_at timestamptz not null default now()
);
create index storefront_versions_vendor_idx on public.storefront_versions (vendor_id, created_at desc);

-- ── Engagement ───────────────────────────────────────────────────────────
create table public.reviews (
  id            uuid primary key default gen_random_uuid(),
  product_id    uuid not null references public.products (id) on delete cascade,
  vendor_id     uuid not null references public.vendors (id) on delete cascade,
  customer_id   uuid not null references public.profiles (id) on delete cascade,
  order_item_id uuid unique references public.order_items (id) on delete set null,
  rating        integer not null check (rating between 1 and 5),
  title         text,
  body          text,
  status        public.review_status not null default 'pending',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index reviews_product_idx on public.reviews (product_id, status);

create table public.store_follows (
  customer_id uuid not null references public.profiles (id) on delete cascade,
  vendor_id   uuid not null references public.vendors (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (customer_id, vendor_id)
);

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null,
  title      text not null,
  body       text,
  data       jsonb not null default '{}'::jsonb,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, read_at, created_at desc);

-- ── Support & audit ──────────────────────────────────────────────────────
create table public.support_tickets (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.profiles (id) on delete set null,
  name       text,
  email      text not null,
  subject    text not null,
  message    text not null,
  status     public.ticket_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.audit_logs (
  id         bigint generated always as identity primary key,
  actor_id   uuid references public.profiles (id) on delete set null,
  action     text not null,
  entity     text,
  entity_id  text,
  before     jsonb,
  after      jsonb,
  ip         inet,
  user_agent text,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);

-- ── updated_at triggers ─────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','vendors','products','orders','payments','payouts','subscriptions',
    'ai_sessions','reviews','support_tickets','platform_settings','vendor_payout_accounts'
  ] loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;


-- ===== 20261219000200_rls.sql =====
-- JOVAN rebuild · 0002 · row-level security
-- Principle: the browser gets the least it needs. Money movement, order creation,
-- payment verification and plan changes happen through the serverless API using
-- the service role. Vendors and customers read/write only their own rows.

-- ── Helpers (security definer avoids recursive RLS) ──────────────────────────
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.owns_vendor(p_vendor_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.vendors where id = p_vendor_id and owner_id = auth.uid());
$$;

create or replace function public.is_order_customer(p_order_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.orders where id = p_order_id and customer_id = auth.uid());
$$;

create or replace function public.is_order_vendor(p_order_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.order_items oi
    join public.vendors v on v.id = oi.vendor_id
    where oi.order_id = p_order_id and v.owner_id = auth.uid()
  );
$$;

grant execute on function public.is_admin(), public.owns_vendor(uuid),
  public.is_order_customer(uuid), public.is_order_vendor(uuid) to anon, authenticated;

-- ── Enable RLS everywhere ────────────────────────────────────────────────────
alter table public.profiles                enable row level security;
alter table public.platform_settings       enable row level security;
alter table public.categories              enable row level security;
alter table public.vendors                 enable row level security;
alter table public.vendor_payout_accounts  enable row level security;
alter table public.products                enable row level security;
alter table public.orders                  enable row level security;
alter table public.order_items             enable row level security;
alter table public.payments                enable row level security;
alter table public.paystack_events         enable row level security;
alter table public.payouts                 enable row level security;
alter table public.subscriptions           enable row level security;
alter table public.featured_placements     enable row level security;
alter table public.discount_codes          enable row level security;
alter table public.ai_sessions             enable row level security;
alter table public.ai_usage                enable row level security;
alter table public.storefront_versions     enable row level security;
alter table public.reviews                 enable row level security;
alter table public.store_follows           enable row level security;
alter table public.notifications           enable row level security;
alter table public.support_tickets         enable row level security;
alter table public.audit_logs              enable row level security;

-- ── profiles ────────────────────────────────────────────────────────────────
create policy profiles_select on public.profiles for select
  using (id = auth.uid() or public.is_admin());
create policy profiles_update_own on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_admin_all on public.profiles for all
  using (public.is_admin()) with check (public.is_admin());

-- ── platform_settings ───────────────────────────────────────────────────────
create policy settings_public_read on public.platform_settings for select
  using (key in ('public_site', 'pricing', 'commission_notice', 'legal_links'));
create policy settings_admin_all on public.platform_settings for all
  using (public.is_admin()) with check (public.is_admin());

-- ── categories ──────────────────────────────────────────────────────────────
create policy categories_public_read on public.categories for select using (active);
create policy categories_admin_all on public.categories for all
  using (public.is_admin()) with check (public.is_admin());

-- ── vendors ─────────────────────────────────────────────────────────────────
create policy vendors_public_read on public.vendors for select
  using (status = 'published' or owner_id = auth.uid() or public.is_admin());
create policy vendors_owner_insert on public.vendors for insert
  with check (owner_id = auth.uid());
create policy vendors_owner_update on public.vendors for update
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy vendors_owner_delete on public.vendors for delete
  using (owner_id = auth.uid() or public.is_admin());
create policy vendors_admin_all on public.vendors for all
  using (public.is_admin()) with check (public.is_admin());

-- ── payout accounts (masked metadata only) ─────────────────────────────────
create policy payout_accounts_owner on public.vendor_payout_accounts for all
  using (public.owns_vendor(vendor_id)) with check (public.owns_vendor(vendor_id));
create policy payout_accounts_admin on public.vendor_payout_accounts for all
  using (public.is_admin()) with check (public.is_admin());

-- ── products ────────────────────────────────────────────────────────────────
create policy products_public_read on public.products for select
  using (
    status = 'active' and exists (
      select 1 from public.vendors v where v.id = vendor_id and v.status = 'published'
    )
  );
create policy products_owner_read on public.products for select
  using (public.owns_vendor(vendor_id) or public.is_admin());
create policy products_owner_insert on public.products for insert
  with check (public.owns_vendor(vendor_id));
create policy products_owner_update on public.products for update
  using (public.owns_vendor(vendor_id)) with check (public.owns_vendor(vendor_id));
create policy products_owner_delete on public.products for delete
  using (public.owns_vendor(vendor_id) or public.is_admin());
create policy products_admin_all on public.products for all
  using (public.is_admin()) with check (public.is_admin());

-- ── orders (created only by the server) ────────────────────────────────────
create policy orders_customer_read on public.orders for select
  using (customer_id = auth.uid() or public.is_order_vendor(id) or public.is_admin());
create policy orders_admin_all on public.orders for all
  using (public.is_admin()) with check (public.is_admin());

-- ── order items ────────────────────────────────────────────────────────────
create policy order_items_read on public.order_items for select
  using (public.is_order_customer(order_id) or public.owns_vendor(vendor_id) or public.is_admin());
create policy order_items_vendor_update on public.order_items for update
  using (public.owns_vendor(vendor_id)) with check (public.owns_vendor(vendor_id));
create policy order_items_admin_all on public.order_items for all
  using (public.is_admin()) with check (public.is_admin());

-- ── payments / webhook inbox / payouts (private) ──────────────────────────
create policy payments_admin_read on public.payments for select using (public.is_admin());
create policy paystack_events_admin_read on public.paystack_events for select using (public.is_admin());
create policy payouts_vendor_read on public.payouts for select
  using (public.owns_vendor(vendor_id) or public.is_admin());
create policy payouts_admin_all on public.payouts for all
  using (public.is_admin()) with check (public.is_admin());

-- ── subscriptions / featured placement / discounts ────────────────────────
create policy subscriptions_vendor_read on public.subscriptions for select
  using (public.owns_vendor(vendor_id) or public.is_admin());
create policy subscriptions_admin_all on public.subscriptions for all
  using (public.is_admin()) with check (public.is_admin());

create policy featured_public_read on public.featured_placements for select
  using ((active and now() between starts_at and ends_at) or public.owns_vendor(vendor_id) or public.is_admin());
create policy featured_admin_all on public.featured_placements for all
  using (public.is_admin()) with check (public.is_admin());

create policy discounts_vendor_read on public.discount_codes for select
  using (public.owns_vendor(vendor_id) or public.is_admin());
create policy discounts_vendor_write on public.discount_codes for all
  using (public.owns_vendor(vendor_id)) with check (public.owns_vendor(vendor_id));
create policy discounts_admin_all on public.discount_codes for all
  using (public.is_admin()) with check (public.is_admin());

-- ── AI Studio ─────────────────────────────────────────────────────────────
create policy ai_sessions_vendor on public.ai_sessions for all
  using (public.owns_vendor(vendor_id)) with check (public.owns_vendor(vendor_id));
create policy ai_sessions_admin on public.ai_sessions for all
  using (public.is_admin()) with check (public.is_admin());
create policy ai_usage_vendor_read on public.ai_usage for select
  using (public.owns_vendor(vendor_id) or public.is_admin());
create policy ai_usage_admin_all on public.ai_usage for all
  using (public.is_admin()) with check (public.is_admin());

create policy versions_vendor on public.storefront_versions for all
  using (public.owns_vendor(vendor_id)) with check (public.owns_vendor(vendor_id));
create policy versions_admin_read on public.storefront_versions for select using (public.is_admin());

-- ── reviews ───────────────────────────────────────────────────────────────
create policy reviews_public_read on public.reviews for select using (status = 'published');
create policy reviews_customer_read on public.reviews for select using (customer_id = auth.uid());
create policy reviews_customer_insert on public.reviews for insert
  with check (customer_id = auth.uid());
create policy reviews_customer_update on public.reviews for update
  using (customer_id = auth.uid() and status = 'pending')
  with check (customer_id = auth.uid());
create policy reviews_admin_all on public.reviews for all
  using (public.is_admin()) with check (public.is_admin());

-- ── follows ───────────────────────────────────────────────────────────────
create policy follows_own on public.store_follows for all
  using (customer_id = auth.uid()) with check (customer_id = auth.uid());
create policy follows_admin_read on public.store_follows for select using (public.is_admin());

-- ── notifications ─────────────────────────────────────────────────────────
create policy notifications_own_read on public.notifications for select using (user_id = auth.uid());
create policy notifications_own_update on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_admin_all on public.notifications for all
  using (public.is_admin()) with check (public.is_admin());

-- ── support ───────────────────────────────────────────────────────────────
create policy support_insert on public.support_tickets for insert
  with check (user_id is null or user_id = auth.uid());
create policy support_read_own on public.support_tickets for select
  using (user_id = auth.uid() or public.is_admin());
create policy support_admin_all on public.support_tickets for all
  using (public.is_admin()) with check (public.is_admin());

-- ── audit ─────────────────────────────────────────────────────────────────
create policy audit_admin_read on public.audit_logs for select using (public.is_admin());

-- ── Public directory views (RLS still applies via security_invoker) ───────
create view public.public_vendors with (security_invoker = true) as
  select v.id, v.slug, v.name, v.tagline, v.about, v.logo_url, v.banner_url,
         v.theme, v.plan, v.featured_until, v.published_at,
         c.slug as category_slug, c.name as category_name
  from public.vendors v
  left join public.categories c on c.id = v.category_id
  where v.status = 'published';

create view public.public_products with (security_invoker = true) as
  select p.id, p.vendor_id, v.slug as vendor_slug, v.name as vendor_name,
         p.category_id, c.slug as category_slug, p.title, p.slug, p.description,
         p.price_kobo, p.compare_at_kobo, p.stock, p.images, p.created_at
  from public.products p
  join public.vendors v on v.id = p.vendor_id and v.status = 'published'
  left join public.categories c on c.id = p.category_id
  where p.status = 'active';

grant select on public.public_vendors, public.public_products to anon, authenticated;

-- ── Storage buckets ───────────────────────────────────────────────────────
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true),
       ('product-images', 'product-images', true),
       ('store-assets', 'store-assets', true)
on conflict (id) do nothing;

create policy "public read media" on storage.objects for select
  using (bucket_id in ('avatars', 'product-images', 'store-assets'));

create policy "users upload own media" on storage.objects for insert
  with check (
    bucket_id in ('avatars', 'product-images', 'store-assets')
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "users update own media" on storage.objects for update
  using ((storage.foldername(name))[1] = auth.uid()::text);

create policy "users delete own media" on storage.objects for delete
  using ((storage.foldername(name))[1] = auth.uid()::text);


-- ===== 20261219000300_functions.sql =====
-- JOVAN rebuild · 0003 · server-side functions, triggers, guards
-- Money-critical functions are SECURITY DEFINER and executable only by the
-- server (service role / postgres), never by anon or authenticated browsers.

-- ── New auth user → profile ────────────────────────────────────────────────
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, role, full_name, avatar_url)
  values (
    new.id,
    -- Never trust metadata for admin. Only customer or vendor may self-select.
    case when new.raw_user_meta_data->>'role' = 'vendor'
         then 'vendor'::public.user_role else 'customer'::public.user_role end,
    nullif(new.raw_user_meta_data->>'full_name', ''),
    nullif(new.raw_user_meta_data->>'avatar_url', '')
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── Column guards: users cannot promote themselves or edit money fields ────
create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Account role cannot be changed here';
    end if;
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.protect_profile_fields();

create or replace function public.protect_vendor_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if (new.status is distinct from old.status
        and (new.status = 'suspended' or old.status = 'suspended'))
       or new.plan is distinct from old.plan
       or new.featured_until is distinct from old.featured_until
       or new.commission_override_bps is distinct from old.commission_override_bps
       or new.paystack_subaccount_code is distinct from old.paystack_subaccount_code
       or new.owner_id is distinct from old.owner_id then
      raise exception 'That vendor field is managed by JOVAN';
    end if;
  end if;
  return new;
end $$;
create trigger vendors_guard before update on public.vendors
  for each row execute function public.protect_vendor_fields();

-- published_at is owned by the server, never by the client
create or replace function public.set_vendor_published_at()
returns trigger language plpgsql as $$
begin
  if new.status = 'published' and old.status is distinct from 'published' then
    new.published_at := now();
  elsif new.status is not distinct from old.status then
    new.published_at := old.published_at;
  end if;
  return new;
end $$;
create trigger vendors_published_at before update on public.vendors
  for each row execute function public.set_vendor_published_at();

-- Opening a store makes you a vendor; closing your last store makes you a customer again.
create or replace function public.sync_vendor_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.profiles set role = 'vendor' where id = new.owner_id and role = 'customer';
    return new;
  elsif tg_op = 'DELETE' then
    if not exists (select 1 from public.vendors where owner_id = old.owner_id) then
      update public.profiles set role = 'customer' where id = old.owner_id and role = 'vendor';
    end if;
    return old;
  end if;
  return null;
end $$;
create trigger vendors_sync_role_insert after insert on public.vendors
  for each row execute function public.sync_vendor_role();
create trigger vendors_sync_role_delete after delete on public.vendors
  for each row execute function public.sync_vendor_role();

create or replace function public.protect_order_item_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.order_id is distinct from old.order_id
       or new.vendor_id is distinct from old.vendor_id
       or new.product_id is distinct from old.product_id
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
create trigger order_items_guard before update on public.order_items
  for each row execute function public.protect_order_item_fields();

-- ── Notifications helper ───────────────────────────────────────────────────
create or replace function public.send_notification(
  p_user uuid, p_kind text, p_title text, p_body text default null, p_data jsonb default '{}'::jsonb
) returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, kind, title, body, data)
  select p_user, p_kind, p_title, p_body, p_data where p_user is not null;
$$;

-- ── Order number ──────────────────────────────────────────────────────────
create or replace function public.new_order_number()
returns text language sql volatile as $$
  select 'JV' || to_char(now(), 'YYMMDD') || '-' ||
         upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
$$;

-- ── Place order (server only) ─────────────────────────────────────────────
-- Validates products and stock under lock, snapshots commission per line,
-- computes delivery per vendor and an optional discount, then writes the order.
create or replace function public.place_order(
  p_customer_id uuid,
  p_email       text,
  p_name        text,
  p_phone       text,
  p_address     jsonb,
  p_items       jsonb,
  p_discount_code text default null,
  p_notes       text default null
) returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  v_in        record;
  v_product   public.products;
  v_vendor    public.vendors;
  v_bps       integer;
  v_qty       integer;
  v_line      bigint;
  v_commission bigint;
  v_net       bigint;
  v_lines     jsonb := '[]'::jsonb;
  v_vtotals   jsonb := '{}'::jsonb;
  v_vmeta     jsonb := '{}'::jsonb;
  v_subtotal  bigint := 0;
  v_delivery  bigint := 0;
  v_discount  bigint := 0;
  v_total     bigint;
  v_order     public.orders;
  v_line_json jsonb;
  v_vrec      record;
  v_drec      record;
  v_code      text;
  v_fee       bigint;
  v_threshold bigint;
  v_vsub      bigint;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Cart is empty';
  end if;
  if p_email is null or position('@' in p_email) = 0 then
    raise exception 'A valid email is required';
  end if;

  for v_in in
    select (i->>'product_id')::uuid as pid, sum((i->>'quantity')::int) as qty
    from jsonb_array_elements(p_items) i
    group by 1
  loop
    v_qty := v_in.qty;
    if v_qty is null or v_qty < 1 then raise exception 'Invalid quantity'; end if;

    select * into v_product from public.products
      where id = v_in.pid and status = 'active' for update;
    if not found then raise exception 'A product in your cart is no longer available'; end if;

    select * into v_vendor from public.vendors where id = v_product.vendor_id;
    if v_vendor.status <> 'published' then
      raise exception 'The store selling % is not open right now', v_product.title;
    end if;
    if v_product.stock < v_qty then
      raise exception 'Only % left of %', v_product.stock, v_product.title;
    end if;

    select commission_bps into v_bps from public.categories where id = v_product.category_id;
    v_bps := coalesce(v_vendor.commission_override_bps, v_bps, 1500);

    v_line := v_product.price_kobo * v_qty;
    v_commission := (v_line * v_bps) / 10000;
    v_net := v_line - v_commission;

    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id, 'vendor_id', v_vendor.id,
      'title', v_product.title, 'image', coalesce(v_product.images->>0, ''),
      'unit_price', v_product.price_kobo, 'quantity', v_qty, 'line_total', v_line,
      'commission_bps', v_bps, 'commission', v_commission, 'vendor_net', v_net));

    v_subtotal := v_subtotal + v_line;
    v_vtotals := jsonb_set(v_vtotals, array[v_vendor.id::text],
      to_jsonb(coalesce((v_vtotals->>v_vendor.id::text)::bigint, 0) + v_line), true);
    v_vmeta := jsonb_set(v_vmeta, array[v_vendor.id::text],
      jsonb_build_object('delivery', v_vendor.delivery_fee_kobo,
                         'threshold', v_vendor.free_delivery_threshold_kobo), true);
  end loop;

  for v_vrec in select key as k, value as val from jsonb_each(v_vtotals) loop
    v_vsub := (v_vrec.val)::text::bigint;
    v_fee := coalesce((v_vmeta->v_vrec.k->>'delivery')::bigint, 0);
    v_threshold := (v_vmeta->v_vrec.k->>'threshold')::bigint;
    if v_threshold is not null and v_vsub >= v_threshold then v_fee := 0; end if;
    v_delivery := v_delivery + v_fee;
  end loop;

  if p_discount_code is not null and length(trim(p_discount_code)) > 0 then
    v_code := upper(trim(p_discount_code));
    select * into v_drec from public.discount_codes
      where code = v_code and active
        and starts_at <= now() and (ends_at is null or ends_at > now())
        and (max_uses is null or uses < max_uses)
      for update;
    if not found then raise exception 'That discount code is not valid'; end if;
    if v_drec.vendor_id is not null and not (v_vtotals ? v_drec.vendor_id::text) then
      raise exception 'That discount code does not apply to this order';
    end if;
    if v_drec.kind = 'percent' then
      v_discount := (v_subtotal * v_drec.value) / 100;
    else
      v_discount := v_drec.value; -- fixed codes store kobo
    end if;
    v_discount := least(v_discount, v_subtotal);
    update public.discount_codes set uses = uses + 1 where code = v_code;
  end if;

  v_total := greatest(v_subtotal + v_delivery - v_discount, 0);

  insert into public.orders (
    order_number, customer_id, customer_email, customer_name, customer_phone,
    delivery_address, subtotal_kobo, delivery_kobo, discount_kobo, total_kobo,
    discount_code, notes)
  values (
    public.new_order_number(), p_customer_id, lower(trim(p_email)), p_name, p_phone,
    p_address, v_subtotal, v_delivery, v_discount, v_total, v_code, p_notes)
  returning * into v_order;

  for v_line_json in select value from jsonb_array_elements(v_lines) loop
    insert into public.order_items (
      order_id, product_id, vendor_id, title_snapshot, image_snapshot,
      unit_price_kobo, quantity, line_total_kobo, commission_bps, commission_kobo, vendor_net_kobo)
    values (
      v_order.id, (v_line_json->>'product_id')::uuid, (v_line_json->>'vendor_id')::uuid,
      v_line_json->>'title', nullif(v_line_json->>'image', ''),
      (v_line_json->>'unit_price')::bigint, (v_line_json->>'quantity')::int,
      (v_line_json->>'line_total')::bigint, (v_line_json->>'commission_bps')::int,
      (v_line_json->>'commission')::bigint, (v_line_json->>'vendor_net')::bigint);

    update public.products
      set stock = stock - (v_line_json->>'quantity')::int
      where id = (v_line_json->>'product_id')::uuid;
  end loop;

  for v_vrec in select distinct e->>'vendor_id' as vid from jsonb_array_elements(v_lines) e loop
    perform public.send_notification(
      (select owner_id from public.vendors where id = v_vrec.vid::uuid),
      'order', 'New order received', 'Order ' || v_order.order_number || ' is awaiting payment.',
      jsonb_build_object('order_id', v_order.id));
  end loop;

  return v_order;
end $$;

-- ── Confirm payment (webhook / verify, server only, idempotent) ────────────
create or replace function public.confirm_payment(
  p_event_key text, p_reference text, p_amount_kobo bigint, p_channel text,
  p_gateway_response text, p_paid_at timestamptz, p_raw jsonb
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_event_id bigint;
  v_order public.orders;
  v_owner uuid;
begin
  insert into public.paystack_events (event_key, event, reference, payload)
  values (p_event_key, 'charge.success', p_reference, p_raw)
  on conflict (event_key) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    return false; -- already received
  end if;

  begin
    select * into v_order from public.orders
      where paystack_reference = p_reference for update;
    if not found then raise exception 'Unknown payment reference %', p_reference; end if;

    if v_order.payment_status = 'success' then
      update public.paystack_events set processed = true, processed_at = now() where id = v_event_id;
      return false;
    end if;

    if p_amount_kobo <> v_order.total_kobo then
      raise exception 'Amount mismatch: paid % but order is %', p_amount_kobo, v_order.total_kobo;
    end if;

    update public.payments set
      status = 'success', channel = p_channel, gateway_response = p_gateway_response,
      paid_at = coalesce(p_paid_at, now()), raw = p_raw
      where reference = p_reference;

    if not found then
      insert into public.payments (order_id, reference, amount_kobo, status, channel, gateway_response, paid_at, raw)
      values (v_order.id, p_reference, p_amount_kobo, 'success', p_channel, p_gateway_response, coalesce(p_paid_at, now()), p_raw);
    end if;

    update public.orders set payment_status = 'success', status = 'paid' where id = v_order.id;
    update public.order_items set fulfillment_status = 'paid' where order_id = v_order.id;

    perform public.send_notification(v_order.customer_id, 'payment', 'Payment confirmed',
      'We received your payment for ' || v_order.order_number || '.', jsonb_build_object('order_id', v_order.id));

    for v_owner in
      select owner_id from public.vendors
      where id in (select distinct vendor_id from public.order_items where order_id = v_order.id)
    loop
      perform public.send_notification(v_owner, 'sale', 'You have a paid order',
        'Order ' || v_order.order_number || ' is paid and ready to fulfil.',
        jsonb_build_object('order_id', v_order.id));
    end loop;

    update public.paystack_events set processed = true, processed_at = now() where id = v_event_id;
    return true;
  exception when others then
    update public.paystack_events set error = sqlerrm where id = v_event_id;
    return false;
  end;
end $$;

-- ── Cancel unpaid order (restock once) ───────────────────────────────────
create or replace function public.cancel_unpaid_order(p_order_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.payment_status <> 'pending' or v_order.status <> 'pending_payment' then
    raise exception 'Only unpaid orders can be cancelled here';
  end if;

  update public.products p
    set stock = p.stock + oi.quantity
    from public.order_items oi
    where oi.order_id = p_order_id and oi.product_id = p.id;

  update public.orders
    set status = 'cancelled', payment_status = 'abandoned',
        notes = coalesce(notes || ' · ', '') || coalesce(p_reason, 'cancelled')
    where id = p_order_id;
  update public.payments set status = 'abandoned' where order_id = p_order_id and status = 'pending';
end $$;

-- ── Expire stale unpaid orders (called by the daily cron) ───────────────
create or replace function public.expire_pending_orders(p_minutes integer default 30)
returns integer language plpgsql security definer set search_path = public as $$
declare v_row record; v_count integer := 0;
begin
  for v_row in
    select id from public.orders
    where status = 'pending_payment' and payment_status = 'pending'
      and created_at < now() - make_interval(mins => p_minutes)
  loop
    begin
      perform public.cancel_unpaid_order(v_row.id, 'expired');
      v_count := v_count + 1;
    exception when others then null; -- never let one bad order stop the sweep
    end;
  end loop;
  return v_count;
end $$;

-- ── Settlement ledger (split mode: Paystack already split at checkout) ────
create or replace function public.release_payouts(p_release_after_days integer default 7)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_vendor record;
  v_payout_id uuid;
  v_count integer := 0;
begin
  for v_vendor in
    select oi.vendor_id, sum(oi.vendor_net_kobo) as total
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where oi.payout_id is null
      and o.payment_status = 'success'
      and o.status in ('delivered', 'completed')
      and o.updated_at < now() - make_interval(days => p_release_after_days)
    group by oi.vendor_id
  loop
    insert into public.payouts (vendor_id, amount_kobo, status, period_start, period_end)
    values (v_vendor.vendor_id, v_vendor.total, 'pending', current_date, current_date)
    returning id into v_payout_id;

    update public.order_items oi
      set payout_id = v_payout_id
      from public.orders o
      where o.id = oi.order_id
        and oi.vendor_id = v_vendor.vendor_id
        and oi.payout_id is null
        and o.payment_status = 'success'
        and o.status in ('delivered', 'completed')
        and o.updated_at < now() - make_interval(days => p_release_after_days);

    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- ── Verified reviews only ─────────────────────────────────────────────────
create or replace function public.validate_review()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where oi.id = new.order_item_id
      and o.customer_id = new.customer_id
      and o.payment_status = 'success'
      and oi.product_id = new.product_id
  ) then
    raise exception 'Only customers who bought this item can review it';
  end if;
  new.status := 'pending'; -- admin moderates before publication
  return new;
end $$;
create trigger reviews_validate before insert on public.reviews
  for each row execute function public.validate_review();

-- ── AI credits ────────────────────────────────────────────────────────────
create or replace function public.consume_ai_credit(p_vendor_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_period date := date_trunc('month', now())::date; v_used integer; v_limit integer;
begin
  insert into public.ai_usage (vendor_id, period) values (p_vendor_id, v_period)
    on conflict (vendor_id, period) do nothing;
  select used, limit_count into v_used, v_limit from public.ai_usage
    where vendor_id = p_vendor_id and period = v_period for update;
  if v_used >= v_limit then return false; end if;
  update public.ai_usage set used = used + 1 where vendor_id = p_vendor_id and period = v_period;
  return true;
end $$;

-- ── Vendor earnings view ─────────────────────────────────────────────────
create view public.vendor_earnings with (security_invoker = true) as
select vendor_id,
  sum(vendor_net_kobo) filter (where payout_id is null) as unsettled_kobo,
  sum(vendor_net_kobo) as lifetime_kobo,
  count(*) filter (where payout_id is null) as unsettled_items
from public.order_items
group by vendor_id;

-- ── Comments ─────────────────────────────────────────────────────────────
comment on column public.discount_codes.value is 'percent codes: whole percent; fixed codes: kobo';

-- ── Privileges: lock down the money functions ─────────────────────────────
revoke all on function public.place_order(uuid, text, text, text, jsonb, jsonb, text, text) from public, anon, authenticated;
revoke all on function public.confirm_payment(text, text, bigint, text, text, timestamptz, jsonb) from public, anon, authenticated;
revoke all on function public.release_payouts(integer) from public, anon, authenticated;
revoke all on function public.consume_ai_credit(uuid) from public, anon, authenticated;
revoke all on function public.cancel_unpaid_order(uuid, text) from public, anon, authenticated;
revoke all on function public.expire_pending_orders(integer) from public, anon, authenticated;
grant execute on function public.place_order(uuid, text, text, text, jsonb, jsonb, text, text) to service_role;
grant execute on function public.confirm_payment(text, text, bigint, text, text, timestamptz, jsonb) to service_role;
grant execute on function public.release_payouts(integer) to service_role;
grant execute on function public.consume_ai_credit(uuid) to service_role;
grant execute on function public.cancel_unpaid_order(uuid, text) to service_role;
grant execute on function public.expire_pending_orders(integer) to service_role;
grant select on public.vendor_earnings to authenticated;

-- ── Realtime for notifications (optional but useful) ────────────────────
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when others then null;
end $$;


-- ===== 20261219000400_grants.sql =====
-- JOVAN rebuild · 0004 · API role grants
-- RLS decides WHICH ROWS a role may see. These grants decide whether the role
-- may touch the table at all. Both are required. Least privilege:
--   anon          → public catalog reads + contact form
--   authenticated → own account/store/orders per RLS
--   service_role  → the server (bypasses RLS)

grant usage on schema public to anon, authenticated, service_role;

-- Public visitors
grant select on public.categories, public.vendors, public.products,
  public.reviews, public.featured_placements, public.platform_settings to anon;
grant insert on public.support_tickets to anon; -- policy forces user_id null
grant select on public.public_vendors, public.public_products to anon;

-- Signed-in users
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.vendors to authenticated;
grant select, insert, update on public.vendor_payout_accounts to authenticated;
grant select, insert, update, delete on public.products to authenticated;
grant select on public.orders to authenticated;
grant select, update on public.order_items to authenticated;
grant select on public.payments, public.paystack_events, public.payouts,
  public.subscriptions, public.featured_placements, public.ai_usage,
  public.audit_logs, public.platform_settings, public.categories to authenticated;
grant select, insert, update, delete on public.discount_codes,
  public.ai_sessions, public.storefront_versions, public.store_follows to authenticated;
grant select, insert, update on public.reviews to authenticated;
grant select, update on public.notifications to authenticated;
grant select, insert on public.support_tickets to authenticated;
grant select on public.public_vendors, public.public_products, public.vendor_earnings to authenticated;

-- The server (service role). Vercel functions use this.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Future objects created by the owner should still be usable by the server.
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;


-- ===== 20261219000500_manual_transfer.sql =====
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


-- ===== 20261219000600_operations.sql =====
-- JOVAN rebuild · 0006 · operations: vendor reviews, admin tools, rate limits, manual refunds

-- ── Vendors can read reviews on their own products ───────────────────────
create policy reviews_vendor_read on public.reviews for select
  using (public.owns_vendor(vendor_id));

-- ── Support inbox: admins may update status (RLS restricts to admins) ────
grant update on public.support_tickets to authenticated;

-- ── Rate limiting (server-only, shared across serverless instances) ──────
create table public.rate_limits (
  key          text primary key,
  window_start timestamptz not null default now(),
  count        integer not null default 0
);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;

create or replace function public.check_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_row public.rate_limits;
begin
  if p_limit < 1 or p_window_seconds < 1 then return true; end if;
  insert into public.rate_limits (key) values (p_key) on conflict (key) do nothing;
  select * into v_row from public.rate_limits where key = p_key for update;
  if v_row.window_start < now() - make_interval(secs => p_window_seconds) then
    update public.rate_limits set window_start = now(), count = 1 where key = p_key;
    return true;
  end if;
  if v_row.count >= p_limit then return false; end if;
  update public.rate_limits set count = count + 1 where key = p_key;
  return true;
end $$;
revoke all on function public.check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;

-- Public support form: max 5 messages per email per hour (and per IP is
-- handled by the platform). This is a DB guard, not just a client one.
create or replace function public.limit_support_tickets()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.support_tickets
      where email = new.email and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many messages from this email. Please try again later.';
  end if;
  return new;
end $$;
create trigger support_tickets_rate before insert on public.support_tickets
  for each row execute function public.limit_support_tickets();

-- ── Manual refunds (money is returned from the Opay account by the admin) ─
create or replace function public.refund_manual_payment(
  p_order_id uuid, p_actor uuid, p_amount_kobo bigint default null, p_note text default null
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_order public.orders; v_role public.user_role; v_amount bigint;
begin
  select role into v_role from public.profiles where id = p_actor;
  if v_role <> 'admin' then raise exception 'Only JOVAN can record a manual refund'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.payment_method <> 'manual_transfer' or v_order.payment_status <> 'success' then
    raise exception 'Only a paid bank-transfer order can be refunded here';
  end if;
  v_amount := least(coalesce(p_amount_kobo, v_order.total_kobo), v_order.total_kobo);
  update public.payments set status = 'refunded',
    gateway_response = left(coalesce(p_note, 'Manual refund recorded'), 300)
    where order_id = p_order_id and reference = 'MAN-' || v_order.order_number;
  update public.orders set payment_status = 'refunded', status = 'refunded' where id = p_order_id;
  perform public.send_notification(v_order.customer_id, 'refund', 'Refund recorded',
    'A refund of ' || (v_amount / 100) || ' Naira was recorded for ' || v_order.order_number || '.',
    jsonb_build_object('order_id', p_order_id));
  return v_amount;
end $$;
revoke all on function public.refund_manual_payment(uuid, uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.refund_manual_payment(uuid, uuid, bigint, text) to service_role;


-- ===== 20261219000700_order_status_sync.sql =====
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


-- ===== 20261219000800_vendor_direct.sql =====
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


-- ===== 20261219000900_vendor_payment_link.sql =====
-- JOVAN rebuild · 0009 · optional vendor payment link
-- Lets a vendor paste a payment page link (e.g. a Paystack payment page made in
-- the Paystack dashboard) without any API keys. Customers pay there and still
-- submit a reference + proof that the vendor confirms.

alter table public.vendor_payment_accounts
  add column payment_link text
  check (payment_link is null or payment_link ~ '^https://[^[:space:]]{4,300}$');


-- ===== 20261219001000_commission_payment.sql =====
-- JOVAN rebuild · 0010 · commission payment submissions
-- The Opay account is JOVAN's commission account only. Vendors see it when
-- they have commission due and record the transfer they made.

alter table public.commission_charges
  add column submitted_at timestamptz,
  add column submitted_reference text,
  add column submitted_note text;

create index if not exists commission_charges_vendor_status_idx
  on public.commission_charges (vendor_id, status, created_at desc);


-- ===== seed.sql =====
-- JOVAN rebuild · seed data
-- Safe to re-run. Rates and plan prices are starting assumptions the owner can
-- change from the admin console (see ASSUMPTIONS.md).

insert into public.categories (slug, name, commission_bps, position) values
  ('fashion',      'Fashion & Style',      1200, 1),
  ('beauty',       'Beauty & Care',        1500, 2),
  ('electronics',  'Electronics',           700, 3),
  ('home-living',  'Home & Living',        1200, 4),
  ('food-drinks',  'Food & Drinks',        1000, 5),
  ('crafts',       'Arts & Crafts',        1000, 6),
  ('digital',      'Digital Goods',        2000, 7),
  ('services',     'Services',             1500, 8),
  ('others',       'Everything Else',      1500, 9)
on conflict (slug) do nothing;

insert into public.platform_settings (key, value) values
  ('public_site', jsonb_build_object(
     'name', 'JOVAN',
     'tagline', 'Make your work easy to buy.',
     'domain', 'https://jovanon.vercel.app',
     'support_email', 'orjijenickstar@gmail.com',
     'country', 'NG',
     'currency', 'NGN',
     '_note', 'Owner values - update if the domain or support email changes.'
  )),
  ('pricing', jsonb_build_object(
     'currency', 'NGN',
     'commission_range_bps', jsonb_build_array(700, 2200),
     'ai_studio_monthly_kobo', 950000,
     'plans', jsonb_build_object(
        'pro', jsonb_build_object(
          'price_kobo', 1250000, 'period', 'month',
          'includes', jsonb_build_array('AI Studio', 'Advanced analytics', 'Priority support', '20 AI credits / month')
        ),
        'featured', jsonb_build_object(
          'price_kobo', 500000, 'period', '30 days',
          'includes', jsonb_build_array('Featured badge', 'Home page placement', 'Marketplace boost')
        )
     ),
     'payout_release_days', 7
  )),
  ('commission_notice', jsonb_build_object(
     'text', 'Commission is charged on successful, verified sales only. Paystack processing fees are separate and are not charged to the buyer.'
  )),
  ('legal_links', jsonb_build_object(
     'terms', '/terms.html', 'privacy', '/privacy.html', 'refunds', '/refunds.html',
     'vendor_agreement', '/vendor-agreement.html', 'acceptable_use', '/acceptable-use.html',
     'buyer_protection', '/buyer-protection.html', 'cookies', '/cookies.html'
  ))
on conflict (key) do nothing;

commit;