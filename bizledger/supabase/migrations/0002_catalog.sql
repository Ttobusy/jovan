-- ============================================================================
-- BizLedger · 0002 catalog: categories, units, payment methods, products,
-- customers, suppliers.  Column-level grants hide cost prices from clients.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- categories (custom, per business; kind drives where they show up)
-- ---------------------------------------------------------------------------
create table if not exists public.categories (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  kind        text not null default 'expense'
                check (kind in ('expense','sale','product')),
  color       text,
  icon        text,
  archived    boolean not null default false,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (business_id, kind, name)
);

-- ---------------------------------------------------------------------------
-- units (pcs, kg, plate, hour ...)
-- ---------------------------------------------------------------------------
create table if not exists public.units (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 40),
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (business_id, name)
);

-- ---------------------------------------------------------------------------
-- payment methods (cash, transfer, POS, credit + custom)
-- ---------------------------------------------------------------------------
create table if not exists public.payment_methods (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 40),
  kind        text not null default 'cash'
                check (kind in ('cash','transfer','pos','card','credit','other')),
  enabled     boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (business_id, name)
);

-- ---------------------------------------------------------------------------
-- products & services
-- ---------------------------------------------------------------------------
create table if not exists public.products (
  id                 uuid primary key default gen_random_uuid(),
  business_id        uuid not null references public.businesses(id) on delete cascade,
  name               text not null check (char_length(name) between 1 and 160),
  sku                text,
  type               text not null default 'product' check (type in ('product','service')),
  category_id        uuid references public.categories(id) on delete set null,
  unit_id            uuid references public.units(id) on delete set null,
  cost_price         numeric(16,2) not null default 0 check (cost_price >= 0),
  selling_price      numeric(16,2) not null default 0 check (selling_price >= 0),
  track_stock        boolean not null default true,
  stock_qty          numeric(16,3) not null default 0,
  low_stock_threshold numeric(16,3) not null default 0,
  is_active          boolean not null default true,
  custom_fields      jsonb not null default '{}'::jsonb,
  opening_stock_cost numeric(16,2),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid references public.profiles(id)
);

create index if not exists products_business_idx on public.products(business_id, is_active);
create index if not exists products_low_stock_idx on public.products(business_id) where is_active and track_stock;

-- ---------------------------------------------------------------------------
-- customers & suppliers
-- ---------------------------------------------------------------------------
create table if not exists public.customers (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 160),
  phone       text,
  email       text,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid references public.profiles(id)
);

create table if not exists public.suppliers (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 160),
  phone       text,
  email       text,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid references public.profiles(id)
);

create index if not exists customers_business_idx on public.customers(business_id, name);
create index if not exists suppliers_business_idx on public.suppliers(business_id, name);

-- ---------------------------------------------------------------------------
-- RLS (tenancy)
-- ---------------------------------------------------------------------------
alter table public.categories      enable row level security;
alter table public.units           enable row level security;
alter table public.payment_methods enable row level security;
alter table public.products        enable row level security;
alter table public.customers       enable row level security;
alter table public.suppliers       enable row level security;

do $$
declare t text;
begin
  foreach t in array array['categories','units','payment_methods','products','customers','suppliers'] loop
    execute format('drop policy if exists %I_select on public.%I', t, t);
    execute format('create policy %I_select on public.%I for select using (public.is_business_member(business_id) or public.is_super_admin())', t, t);

    execute format('drop policy if exists %I_insert on public.%I', t, t);
    execute format('create policy %I_insert on public.%I for insert with check (public.business_can_write(business_id) and public.has_min_role(business_id, %L))', t, t, case when t = 'products' then 'manager' else 'sales' end);

    execute format('drop policy if exists %I_update on public.%I', t, t);
    execute format('create policy %I_update on public.%I for update using (public.business_can_write(business_id) and public.has_min_role(business_id, %L)) with check (public.business_can_write(business_id) and public.has_min_role(business_id, %L))', t, t, case when t = 'products' then 'manager' else 'sales' end, case when t = 'products' then 'manager' else 'sales' end);

    execute format('drop policy if exists %I_delete on public.%I', t, t);
    execute format('create policy %I_delete on public.%I for delete using (public.business_can_write(business_id) and public.has_min_role(business_id, %L))', t, t, case when t = 'products' then 'owner' else 'manager' end);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Column-level grants: clients may never SELECT a cost column directly.
-- Cost data is only ever returned by SECURITY DEFINER functions that check
-- the caller's role for that business (see 0005_rpcs.sql).
-- ---------------------------------------------------------------------------
do $$
declare
  cols text;
begin
  -- products: SELECT everything except the cost columns
  select string_agg(quote_ident(column_name), ', ')
    into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'products'
    and column_name not in ('cost_price','opening_stock_cost');

  execute format('revoke all on public.products from authenticated, anon');
  execute format('grant select (%s) on public.products to authenticated', cols);
  -- writes are still governed by the row level policies (manager+ only);
  -- cost columns stay unreadable no matter which role writes.
  grant insert, update, delete on public.products to authenticated;
end $$;
