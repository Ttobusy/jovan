insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'jovan-verification-documents',
  'jovan-verification-documents',
  false,
  5242880,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

create table if not exists public.jovan_vendor_verification_requests (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references auth.users(id) on delete cascade,
  business_name text not null check (length(business_name) between 2 and 100),
  phone text not null check (phone ~ '^\+?[0-9][0-9 -]{7,18}$'),
  address text not null check (length(address) between 5 and 300),
  document_path text not null,
  document_type text not null check (document_type in ('identity', 'business')),
  phone_fingerprint text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewer_id uuid references auth.users(id),
  reviewer_note text not null default '' check (length(reviewer_note) <= 1000),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique (vendor_id)
);
create index if not exists jovan_vendor_verification_review_idx
  on public.jovan_vendor_verification_requests (status, submitted_at desc);
create index if not exists jovan_vendor_verification_phone_idx
  on public.jovan_vendor_verification_requests (phone_fingerprint);

create table if not exists public.jovan_verification_upload_sessions (
  path text primary key,
  vendor_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists jovan_verification_upload_sessions_vendor_idx
  on public.jovan_verification_upload_sessions (vendor_id, created_at desc);
alter table public.jovan_verification_upload_sessions enable row level security;
revoke all on public.jovan_verification_upload_sessions from public, anon, authenticated;
grant select, insert, delete on public.jovan_verification_upload_sessions to service_role;

create table if not exists public.jovan_vendor_public_badges (
  vendor_id uuid primary key references auth.users(id) on delete cascade,
  tier text not null default 'basic' check (tier in ('basic', 'verified', 'trusted')),
  updated_at timestamptz not null default now()
);
alter table public.jovan_vendor_public_badges enable row level security;
drop policy if exists "Public can read vendor trust badges" on public.jovan_vendor_public_badges;
create policy "Public can read vendor trust badges"
  on public.jovan_vendor_public_badges for select to anon, authenticated using (true);
revoke all on public.jovan_vendor_public_badges from public, anon, authenticated;
grant select on public.jovan_vendor_public_badges to anon, authenticated;
grant select, insert, update, delete on public.jovan_vendor_public_badges to service_role;
insert into public.jovan_vendor_public_badges (vendor_id, tier)
select id, 'basic' from auth.users
where raw_app_meta_data ->> 'role' = 'vendor'
on conflict (vendor_id) do nothing;

create table if not exists public.jovan_store_reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.jovan_payment_orders(id) on delete cascade,
  store_id text not null references public.jovan_public_stores(store_id) on delete cascade,
  product_id text,
  customer_id uuid not null references auth.users(id) on delete cascade,
  vendor_id uuid not null references auth.users(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  body text not null default '' check (length(body) <= 2000),
  vendor_reply text not null default '' check (length(vendor_reply) <= 1000),
  status text not null default 'published' check (status in ('published', 'hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.jovan_store_reviews
  add column if not exists product_id text;
alter table public.jovan_store_reviews
  drop constraint if exists jovan_store_reviews_order_id_key;
create unique index if not exists jovan_store_reviews_order_product_idx
  on public.jovan_store_reviews (order_id, (coalesce(product_id, '')));
alter table public.jovan_store_reviews
  add column if not exists status text not null default 'published'
  check (status in ('published', 'hidden'));
create index if not exists jovan_store_reviews_public_idx
  on public.jovan_store_reviews (store_id, created_at desc);
create index if not exists jovan_store_reviews_product_public_idx
  on public.jovan_store_reviews (store_id, product_id, created_at desc)
  where product_id is not null;
create index if not exists jovan_store_reviews_vendor_idx
  on public.jovan_store_reviews (vendor_id, created_at desc);
alter table public.jovan_store_reviews enable row level security;
drop policy if exists "Public can read store reviews" on public.jovan_store_reviews;
create policy "Public can read store reviews"
  on public.jovan_store_reviews for select to anon, authenticated using (status = 'published');
revoke all on public.jovan_store_reviews from public, anon, authenticated;
grant select (id, store_id, product_id, rating, body, vendor_reply, created_at)
  on public.jovan_store_reviews to anon, authenticated;
grant select, insert, update, delete on public.jovan_store_reviews to service_role;

create table if not exists public.jovan_trust_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users(id) on delete set null,
  target_type text not null check (target_type in ('review', 'vendor', 'product', 'message')),
  target_id text not null,
  target_store_id text references public.jovan_public_stores(store_id) on delete set null,
  reason text not null check (length(reason) between 10 and 1000),
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  reviewer_id uuid references auth.users(id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
alter table public.jovan_trust_reports
  add column if not exists target_store_id text references public.jovan_public_stores(store_id) on delete set null;
create index if not exists jovan_trust_reports_status_idx
  on public.jovan_trust_reports (status, created_at desc);

create table if not exists public.jovan_product_moderation (
  store_id text not null references public.jovan_public_stores(store_id) on delete cascade,
  product_id text not null,
  status text not null check (status in ('hidden', 'visible')),
  reviewer_id uuid not null references auth.users(id),
  note text not null default '' check (length(note) <= 1000),
  updated_at timestamptz not null default now(),
  primary key (store_id, product_id)
);
alter table public.jovan_product_moderation enable row level security;
revoke all on public.jovan_product_moderation from public, anon, authenticated;
grant select, insert, update, delete on public.jovan_product_moderation to service_role;
drop policy if exists "Public can read only hidden product identifiers" on public.jovan_product_moderation;
create policy "Public can read only hidden product identifiers"
  on public.jovan_product_moderation for select to anon, authenticated
  using (status = 'hidden');
grant select (store_id, product_id) on public.jovan_product_moderation to anon, authenticated;

alter table public.jovan_vendor_verification_requests enable row level security;
alter table public.jovan_trust_reports enable row level security;
revoke all on public.jovan_vendor_verification_requests, public.jovan_trust_reports
  from public, anon, authenticated;
grant select, insert, update, delete on public.jovan_vendor_verification_requests to service_role;
grant select, insert, update, delete on public.jovan_trust_reports to service_role;

create or replace function public.jovan_create_vendor_trust_badge()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.raw_app_meta_data ->> 'role' = 'vendor' then
    insert into public.jovan_vendor_public_badges (vendor_id, tier)
    values (new.id, 'basic')
    on conflict (vendor_id) do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists jovan_create_vendor_trust_badge on auth.users;
create trigger jovan_create_vendor_trust_badge
  after insert on auth.users
  for each row execute function public.jovan_create_vendor_trust_badge();
revoke all on function public.jovan_create_vendor_trust_badge() from public, anon, authenticated;
