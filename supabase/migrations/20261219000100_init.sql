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
create type public.subscription_status as enum ('pending', 'active', 'past_due', 'cancelled', 'expired');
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
