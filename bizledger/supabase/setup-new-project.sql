begin;
do $$ begin
  if exists (select 1 from pg_tables where schemaname='public') then raise exception 'public schema is not empty, stopping'; end if;
end $$;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all privileges on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all privileges on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
-- supabase/migrations/0001_core.sql
-- ============================================================================
-- BizLedger · 0001 core: profiles, businesses, members, roles, audit
-- Multi-tenancy: every business-scoped table carries business_id and is
-- protected by RLS policies that check membership in business_members.
-- ============================================================================

-- gen_random_uuid() is built in to Postgres 13+, no extension required.

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  email         text,
  full_name     text,
  avatar_url    text,
  is_super_admin boolean not null default false,
  phone         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- businesses (the tenant)
-- ---------------------------------------------------------------------------
create table if not exists public.businesses (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references public.profiles(id) on delete restrict,
  name            text not null check (char_length(name) between 1 and 120),
  slug            text not null unique,
  template        text not null default 'retail'
                    check (template in ('retail','restaurant','salon','pharmacy','services')),
  currency        text not null default 'NGN',
  currency_symbol text not null default '₦',
  tax_rate        numeric(6,3) not null default 0 check (tax_rate between 0 and 100),
  logo_url        text,
  brand_color     text not null default '#0B2545',
  receipt_footer  text,
  -- module toggles + dashboard card order, e.g. {"modules":{"expenses":true},"cards":["sales","profit"]}
  modules         jsonb not null default '{}'::jsonb,
  dashboard_cards jsonb not null default '[]'::jsonb,
  custom_fields   jsonb not null default '{}'::jsonb,
  status          text not null default 'trial'
                    check (status in ('trial','active','past_due','suspended')),
  trial_ends_at   timestamptz,
  settings        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists businesses_owner_idx on public.businesses(owner_id);

-- ---------------------------------------------------------------------------
-- business_members (the role assignment)
-- ---------------------------------------------------------------------------
create table if not exists public.business_members (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  role        text not null check (role in ('owner','manager','sales')),
  invited_by  uuid references public.profiles(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (business_id, user_id)
);

create index if not exists business_members_user_idx on public.business_members(user_id);

-- ---------------------------------------------------------------------------
-- audit_logs (edits/deletions are logged; records are voided, never erased)
-- ---------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id          bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  table_name  text not null,
  record_id   text,
  action      text not null check (action in ('insert','update','void','restore','delete','login','billing')),
  changes     jsonb not null default '{}'::jsonb,
  actor_id    uuid references public.profiles(id),
  created_at  timestamptz not null default now()
);

create index if not exists audit_logs_business_idx
  on public.audit_logs(business_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists businesses_touch on public.businesses;
create trigger businesses_touch before update on public.businesses
  for each row execute function public.touch_updated_at();

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists members_touch on public.business_members;
create trigger members_touch before update on public.business_members
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Global helpers (all SECURITY DEFINER so they work inside RLS policies and
-- so they can be called from anywhere without leaking another tenant's data)
-- ---------------------------------------------------------------------------
create or replace function public.business_role(p_business_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select m.role
  from public.business_members m
  where m.business_id = p_business_id
    and m.user_id = auth.uid()
$$;

create or replace function public.is_business_member(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.business_members m
    where m.business_id = p_business_id and m.user_id = auth.uid()
  )
$$;

-- owner > manager > sales
create or replace function public.has_min_role(p_business_id uuid, p_min text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (array_position(array['sales','manager','owner'], public.business_role(p_business_id))
     >= array_position(array['sales','manager','owner'], p_min)),
    false
  )
$$;

create or replace function public.business_can_write(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_business_member(p_business_id)
    and coalesce((select b.status <> 'suspended' from public.businesses b where b.id = p_business_id), false)
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select p.is_super_admin from public.profiles p where p.id = auth.uid()), false)
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profiles       enable row level security;
alter table public.businesses     enable row level security;
alter table public.business_members enable row level security;
alter table public.audit_logs     enable row level security;

-- profiles: you can read your own, plus profiles of people sharing a business
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select
  using (
    id = auth.uid()
    or public.is_super_admin()
    or exists (
      select 1
      from public.business_members me
      join public.business_members them on them.business_id = me.business_id
      where me.user_id = auth.uid() and them.user_id = profiles.id
    )
  );

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert
  with check (id = auth.uid());

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid() and is_super_admin = public.is_super_admin());

-- businesses: members can read; only super-admins or the owner can change them
drop policy if exists businesses_select on public.businesses;
create policy businesses_select on public.businesses for select
  using (public.is_business_member(id) or public.is_super_admin());

-- Direct inserts are allowed only for your own brand new business; the app
-- always goes through create_business() which also creates the membership,
-- the subscription and the template seed data in one transaction.
drop policy if exists businesses_insert on public.businesses;
create policy businesses_insert on public.businesses for insert
  with check (owner_id = auth.uid() and status in ('trial','active'));

drop policy if exists businesses_update on public.businesses;
create policy businesses_update on public.businesses for update
  using (public.is_business_member(id) and public.business_role(id) = 'owner')
  with check (public.is_business_member(id) and public.business_role(id) = 'owner');

drop policy if exists businesses_delete on public.businesses;
create policy businesses_delete on public.businesses for delete
  using (owner_id = auth.uid() and public.is_super_admin());

-- members: every member sees the roster; only owners manage it
drop policy if exists members_select on public.business_members;
create policy members_select on public.business_members for select
  using (public.is_business_member(business_id) or public.is_super_admin());

drop policy if exists members_insert on public.business_members;
create policy members_insert on public.business_members for insert
  with check (
    public.is_super_admin()
    or (public.has_min_role(business_id, 'owner') and user_id <> auth.uid())
  );

drop policy if exists members_update on public.business_members;
create policy members_update on public.business_members for update
  using (public.is_business_member(business_id) and public.business_role(business_id) = 'owner')
  with check (public.is_business_member(business_id) and public.business_role(business_id) = 'owner');

drop policy if exists members_delete on public.business_members;
create policy members_delete on public.business_members for delete
  using (
    public.is_super_admin()
    or (public.business_role(business_id) = 'owner' and user_id <> auth.uid())
  );

-- audit: read-only for members, written by the app (service role)
drop policy if exists audit_select on public.audit_logs;
create policy audit_select on public.audit_logs for select
  using (public.has_min_role(business_id, 'manager') or public.is_super_admin());

drop policy if exists audit_insert on public.audit_logs;
create policy audit_insert on public.audit_logs for insert
  with check (public.is_business_member(business_id));

-- supabase/migrations/0002_catalog.sql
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

-- supabase/migrations/0003_sales.sql
-- ============================================================================
-- BizLedger · 0003 sales, sale items, payments, stock movements, purchases
-- Accounting rules enforced here:
--   * cost is snapshotted onto the sale line at the moment of sale
--   * credit sales are sales but do not create cash until paid
--   * buying stock is NOT an expense (it is a purchase -> inventory movement)
--   * records are voided, never deleted
-- ============================================================================

-- ---------------------------------------------------------------------------
-- sales
-- ---------------------------------------------------------------------------
create table if not exists public.sales (
  id              uuid primary key default gen_random_uuid(),
  business_id     uuid not null references public.businesses(id) on delete cascade,
  invoice_no      text not null,
  customer_id     uuid references public.customers(id) on delete set null,
  customer_name   text,
  sold_by         uuid references public.profiles(id),
  sold_at         timestamptz not null default now(),
  subtotal        numeric(16,2) not null default 0,
  discount_total  numeric(16,2) not null default 0,
  tax_amount      numeric(16,2) not null default 0,
  total           numeric(16,2) not null default 0,
  amount_paid     numeric(16,2) not null default 0,
  cost_total      numeric(16,2) not null default 0,   -- COGS snapshot
  payment_status  text not null default 'paid'
                    check (payment_status in ('paid','partial','unpaid')),
  status          text not null default 'completed'
                    check (status in ('completed','void')),
  method_name     text,                               -- dominant payment method
  method_kind     text check (method_kind in ('cash','transfer','pos','card','credit','other')),
  is_credit       boolean not null default false,
  notes           text,
  voided_at       timestamptz,
  voided_by       uuid references public.profiles(id),
  void_reason     text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (business_id, invoice_no)
);

create index if not exists sales_business_date_idx on public.sales(business_id, sold_at desc);
create index if not exists sales_status_idx on public.sales(business_id, status, sold_at desc);
create index if not exists sales_customer_idx on public.sales(business_id, customer_id);

-- ---------------------------------------------------------------------------
-- sale_items  (unit_cost is the COGS at time of sale - never recomputed)
-- ---------------------------------------------------------------------------
create table if not exists public.sale_items (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references public.businesses(id) on delete cascade,
  sale_id       uuid not null references public.sales(id) on delete cascade,
  product_id    uuid references public.products(id) on delete set null,
  name          text not null,
  sku           text,
  qty           numeric(16,3) not null check (qty > 0),
  unit_price    numeric(16,2) not null default 0,
  unit_discount numeric(16,2) not null default 0,
  unit_cost     numeric(16,2) not null default 0,     -- COGS snapshot
  line_total    numeric(16,2) not null default 0,
  line_cost     numeric(16,2) not null default 0,
  created_at    timestamptz not null default now()
);

create index if not exists sale_items_sale_idx on public.sale_items(sale_id);
create index if not exists sale_items_business_idx on public.sale_items(business_id);
create index if not exists sale_items_product_idx on public.sale_items(product_id);

-- ---------------------------------------------------------------------------
-- payments: the single source of truth for money in / money out
--   direction 'in'  -> cash received (cash sale, part payment, debt repayment)
--   direction 'out' -> cash paid    (stock purchase, supplier debt repayment)
-- Debt repayments and stock purchases are NEVER sales or expenses.
-- ---------------------------------------------------------------------------
create table if not exists public.payments (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses(id) on delete cascade,
  direction    text not null check (direction in ('in','out')),
  sale_id      uuid references public.sales(id) on delete set null,
  debt_id      uuid,                                  -- FK added in 0004
  purchase_id  uuid,                                  -- FK added in 0004
  amount       numeric(16,2) not null check (amount > 0),
  paid_at      timestamptz not null default now(),
  method_name  text not null default 'Cash',
  method_kind  text not null default 'cash'
                 check (method_kind in ('cash','transfer','pos','card','credit','other')),
  note         text,
  -- what this money was for; keeps the cash flow report honest
  payment_kind text not null default 'sale'
                 check (payment_kind in ('sale','part_payment','debt_repayment','purchase','other')),
  created_by   uuid references public.profiles(id),
  voided_at    timestamptz,
  created_at   timestamptz not null default now()
);

create index if not exists payments_business_date_idx on public.payments(business_id, paid_at desc);
create index if not exists payments_sale_idx on public.payments(sale_id);
create index if not exists payments_debt_idx on public.payments(debt_id);
create index if not exists payments_direction_idx on public.payments(business_id, direction, paid_at desc);

-- ---------------------------------------------------------------------------
-- inventory_movements: every stock change, with reason and running trail
-- ---------------------------------------------------------------------------
create table if not exists public.inventory_movements (
  id             bigint generated always as identity primary key,
  business_id    uuid not null references public.businesses(id) on delete cascade,
  product_id     uuid not null references public.products(id) on delete cascade,
  kind           text not null
                   check (kind in ('opening','sale','restock','adjustment','return','void','import')),
  qty_delta      numeric(16,3) not null,
  unit_cost      numeric(16,2),                       -- cost of this movement
  reference_type text,
  reference_id   text,
  note           text,
  created_by     uuid references public.profiles(id),
  created_at     timestamptz not null default now()
);

create index if not exists movements_product_idx
  on public.inventory_movements(product_id, created_at desc);

-- ---------------------------------------------------------------------------
-- purchases: buying stock. Increases inventory, optionally creates a
-- supplier debt. NEVER written into expenses.
-- ---------------------------------------------------------------------------
create table if not exists public.purchases (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses(id) on delete cascade,
  supplier_id  uuid references public.suppliers(id) on delete set null,
  supplier_name text,
  product_id   uuid references public.products(id) on delete set null,
  product_name text,
  qty          numeric(16,3) not null check (qty > 0),
  unit_cost    numeric(16,2) not null check (unit_cost >= 0),
  total        numeric(16,2) not null,
  paid_amount  numeric(16,2) not null default 0,
  status       text not null default 'received' check (status in ('received','void')),
  purchased_at timestamptz not null default now(),
  notes        text,
  voided_at    timestamptz,
  voided_by    uuid references public.profiles(id),
  created_by   uuid references public.profiles(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists purchases_business_idx on public.purchases(business_id, purchased_at desc);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.sales                enable row level security;
alter table public.sale_items           enable row level security;
alter table public.payments             enable row level security;
alter table public.inventory_movements  enable row level security;
alter table public.purchases            enable row level security;

do $$
declare t text;
begin
  foreach t in array array['sales','sale_items','payments','inventory_movements','purchases'] loop
    execute format('drop policy if exists %I_select on public.%I', t, t);
    execute format('create policy %I_select on public.%I for select using (public.is_business_member(business_id) or public.is_super_admin())', t, t);

    execute format('drop policy if exists %I_insert on public.%I', t, t);
    execute format('create policy %I_insert on public.%I for insert with check (public.business_can_write(business_id) and public.has_min_role(business_id, %L))', t, t,
      case when t in ('sale_items','inventory_movements') then 'manager' else 'sales' end);

    execute format('drop policy if exists %I_update on public.%I', t, t);
    execute format('create policy %I_update on public.%I for update using (public.business_can_write(business_id) and public.has_min_role(business_id, %L)) with check (public.business_can_write(business_id) and public.has_min_role(business_id, %L))', t, t,
      case when t in ('sale_items','inventory_movements','purchases') then 'manager' else 'sales' end,
      case when t in ('sale_items','inventory_movements','purchases') then 'manager' else 'sales' end);

    execute format('drop policy if exists %I_delete on public.%I', t, t);
    execute format('create policy %I_delete on public.%I for delete using (false)', t, t); -- void, never delete
  end loop;
end $$;

-- clients may never read the COGS column directly (same rule as products)
do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ') into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'sale_items'
    and column_name not in ('unit_cost','line_cost');

  execute format('revoke all on public.sale_items from authenticated, anon');
  execute format('grant select (%s) on public.sale_items to authenticated', cols);
end $$;

-- keep sale totals in sync when payments change
create or replace function public.sync_sale_payment_totals()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale uuid := coalesce(new.sale_id, old.sale_id);
  v_paid numeric(16,2);
  v_total numeric(16,2);
begin
  if v_sale is null then
    return coalesce(new, old);
  end if;

  select coalesce(sum(p.amount), 0) into v_paid
  from public.payments p where p.sale_id = v_sale and p.voided_at is null;

  select s.total into v_total from public.sales s where s.id = v_sale;

  update public.sales s
     set amount_paid = v_paid,
         payment_status = case
           when v_total <= 0 or v_paid >= v_total then 'paid'
           when v_paid > 0 then 'partial'
           else 'unpaid'
         end
   where s.id = v_sale;

  return coalesce(new, old);
end;
$$;

drop trigger if exists payments_sync_sale on public.payments;
create trigger payments_sync_sale
  after insert or update or delete on public.payments
  for each row execute function public.sync_sale_payment_totals();

-- supabase/migrations/0004_expenses_debts_billing.sql
-- ============================================================================
-- BizLedger · 0004 expenses, debts, subscriptions
--   * operating expenses only (stock purchases live in purchases)
--   * customer debt = receivable, supplier debt = payable
--   * debt repayments are payments, never sales or expenses
-- ============================================================================

-- ---------------------------------------------------------------------------
-- expenses (operating costs only)
-- ---------------------------------------------------------------------------
create table if not exists public.expenses (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references public.businesses(id) on delete cascade,
  category_id    uuid references public.categories(id) on delete set null,
  category_name  text,
  amount         numeric(16,2) not null check (amount > 0),
  description    text,
  spent_at       timestamptz not null default now(),
  recurrence     text not null default 'none'
                   check (recurrence in ('none','daily','weekly','monthly','yearly')),
  next_due_at    timestamptz,
  receipt_url    text,
  paid_by        text,
  status         text not null default 'recorded' check (status in ('recorded','void')),
  voided_at      timestamptz,
  voided_by      uuid references public.profiles(id),
  void_reason    text,
  created_by     uuid references public.profiles(id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists expenses_business_date_idx on public.expenses(business_id, spent_at desc);
create index if not exists expenses_recurring_idx on public.expenses(business_id, next_due_at)
  where recurrence <> 'none' and status = 'recorded';

-- ---------------------------------------------------------------------------
-- debts (receivable = money owed to me, payable = money I owe)
-- ---------------------------------------------------------------------------
create table if not exists public.debts (
  id              uuid primary key default gen_random_uuid(),
  business_id     uuid not null references public.businesses(id) on delete cascade,
  direction       text not null check (direction in ('receivable','payable')),
  party_type      text not null default 'customer' check (party_type in ('customer','supplier')),
  party_id        uuid,
  party_name      text not null,
  party_phone     text,
  source          text not null default 'manual' check (source in ('sale','purchase','manual')),
  source_id       uuid,
  original_amount numeric(16,2) not null check (original_amount > 0),
  amount_paid     numeric(16,2) not null default 0,
  currency        text not null default 'NGN',
  incurred_at     timestamptz not null default now(),
  due_date        timestamptz,
  status          text not null default 'open'
                    check (status in ('open','partial','settled')),
  notes           text,
  created_by      uuid references public.profiles(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  voided_at       timestamptz
);

create index if not exists debts_business_idx on public.debts(business_id, status, due_date);
create index if not exists debts_source_idx on public.debts(source, source_id);

alter table public.payments
  add constraint payments_debt_fk foreign key (debt_id) references public.debts(id) on delete set null;
alter table public.payments
  add constraint payments_purchase_fk foreign key (purchase_id) references public.purchases(id) on delete set null;

-- keep debt balances + status in sync with payments
create or replace function public.sync_debt_balance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_debt uuid := coalesce(new.debt_id, old.debt_id);
  v_paid numeric(16,2);
  v_orig numeric(16,2);
begin
  if v_debt is null then
    return coalesce(new, old);
  end if;

  select coalesce(sum(p.amount), 0) into v_paid
  from public.payments p where p.debt_id = v_debt and p.voided_at is null;

  select d.original_amount into v_orig from public.debts d where d.id = v_debt;

  update public.debts d
     set amount_paid = v_paid,
         status = case
           when v_paid >= v_orig then 'settled'
           when v_paid > 0 then 'partial'
           else 'open'
         end,
         updated_at = now()
   where d.id = v_debt;

  return coalesce(new, old);
end;
$$;

drop trigger if exists payments_sync_debt on public.payments;
create trigger payments_sync_debt
  after insert or update or delete on public.payments
  for each row execute function public.sync_debt_balance();

-- ---------------------------------------------------------------------------
-- subscriptions / billing (Paystack)
-- ---------------------------------------------------------------------------
create table if not exists public.subscriptions (
  id                     uuid primary key default gen_random_uuid(),
  business_id            uuid not null unique references public.businesses(id) on delete cascade,
  plan_code              text not null default 'trial'
                           check (plan_code in ('trial','monthly','yearly')),
  status                 text not null default 'trial'
                           check (status in ('trial','active','past_due','cancelled','suspended')),
  interval               text not null default 'monthly' check (interval in ('monthly','yearly')),
  amount                 numeric(16,2) not null default 0,
  currency               text not null default 'NGN',
  paystack_customer_code text,
  paystack_subscription_code text,
  paystack_authorization_code text,
  current_period_start   timestamptz,
  current_period_end     timestamptz,
  trial_ends_at          timestamptz,
  cancelled_at           timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create table if not exists public.billing_events (
  id           bigint generated always as identity primary key,
  business_id  uuid references public.businesses(id) on delete cascade,
  event        text not null,
  payload      jsonb not null default '{}'::jsonb,
  reference    text,
  processed_at timestamptz not null default now()
);

create index if not exists billing_events_business_idx on public.billing_events(business_id, processed_at desc);

alter table public.expenses       enable row level security;
alter table public.debts          enable row level security;
alter table public.subscriptions  enable row level security;
alter table public.billing_events enable row level security;

do $$
declare t text;
begin
  foreach t in array array['expenses','debts'] loop
    execute format('drop policy if exists %I_select on public.%I', t, t);
    execute format('create policy %I_select on public.%I for select using (public.is_business_member(business_id) or public.is_super_admin())', t, t);

    execute format('drop policy if exists %I_insert on public.%I', t, t);
    execute format('create policy %I_insert on public.%I for insert with check (public.business_can_write(business_id) and public.has_min_role(business_id, %L))', t, t,
      case when t = 'expenses' then 'manager' else 'sales' end);

    execute format('drop policy if exists %I_update on public.%I', t, t);
    execute format('create policy %I_update on public.%I for update using (public.business_can_write(business_id) and public.has_min_role(business_id, %L)) with check (public.business_can_write(business_id) and public.has_min_role(business_id, %L))', t, t,
      case when t = 'expenses' then 'manager' else 'sales' end,
      case when t = 'expenses' then 'manager' else 'sales' end);

    execute format('drop policy if exists %I_delete on public.%I', t, t);
    execute format('create policy %I_delete on public.%I for delete using (false)', t, t);
  end loop;
end $$;

-- payments are written by the app through RPCs; members may read their own
drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments for select
  using (public.is_business_member(business_id) or public.is_super_admin());
drop policy if exists payments_insert on public.payments;
create policy payments_insert on public.payments for insert
  with check (public.business_can_write(business_id) and public.has_min_role(business_id, 'sales'));
drop policy if exists payments_update on public.payments;
create policy payments_update on public.payments for update
  using (public.business_can_write(business_id) and public.has_min_role(business_id, 'manager'))
  with check (public.business_can_write(business_id) and public.has_min_role(business_id, 'manager'));
drop policy if exists payments_delete on public.payments;
create policy payments_delete on public.payments for delete using (false);

-- subscriptions: the business owner and super admins only
drop policy if exists subscriptions_select on public.subscriptions;
create policy subscriptions_select on public.subscriptions for select
  using (public.is_super_admin() or exists (
    select 1 from public.businesses b where b.id = subscriptions.business_id and b.owner_id = auth.uid()));
drop policy if exists subscriptions_insert on public.subscriptions;
create policy subscriptions_insert on public.subscriptions for insert
  with check (public.is_super_admin() or exists (
    select 1 from public.businesses b where b.id = subscriptions.business_id and b.owner_id = auth.uid()));
drop policy if exists subscriptions_update on public.subscriptions;
create policy subscriptions_update on public.subscriptions for update
  using (public.is_super_admin() or exists (
    select 1 from public.businesses b where b.id = subscriptions.business_id and b.owner_id = auth.uid()))
  with check (public.is_super_admin() or exists (
    select 1 from public.businesses b where b.id = subscriptions.business_id and b.owner_id = auth.uid()));
drop policy if exists subscriptions_delete on public.subscriptions;
create policy subscriptions_delete on public.subscriptions for delete using (public.is_super_admin());

drop policy if exists billing_events_select on public.billing_events;
create policy billing_events_select on public.billing_events for select
  using (public.is_super_admin() or public.is_business_member(business_id));
drop policy if exists billing_events_insert on public.billing_events;
create policy billing_events_insert on public.billing_events for insert
  with check (public.is_business_member(business_id) or public.is_super_admin());

-- supabase/migrations/0005_transactions.sql
-- ============================================================================
-- BizLedger · 0005 transaction RPCs
-- Every money-moving operation is a single transactional function that
--   (a) verifies the caller's role for THAT business, and
--   (b) applies the accounting rules in one place.
-- Clients (browser or server) can never bypass these checks.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- invoice numbering
-- ---------------------------------------------------------------------------
create or replace function public.next_invoice_no(p_business_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seq bigint;
  v_prefix text;
begin
  select count(*) + 1 into v_seq from public.sales where business_id = p_business_id;
  v_prefix := upper(left(regexp_replace(coalesce((select slug from public.businesses where id = p_business_id), 'INV'), '[^a-z0-9]', '', 'g'), 4));
  if v_prefix is null or v_prefix = '' then v_prefix := 'INV'; end if;
  return v_prefix || '-' || to_char(now(), 'YYMM') || '-' || lpad(v_seq::text, 5, '0');
end;
$$;

-- ---------------------------------------------------------------------------
-- record_sale
--   p_items: [{"product_id":uuid|null,"name":text,"qty":num,"unit_price":num,
--              "unit_discount":num}]
--   p_payments: [{"amount":num,"method_name":text,"method_kind":text,"paid_at":iso}]
-- ---------------------------------------------------------------------------
create or replace function public.record_sale(
  p_business_id   uuid,
  p_items         jsonb,
  p_customer_id   uuid default null,
  p_customer_name text default null,
  p_order_discount numeric default 0,
  p_sold_at       timestamptz default now(),
  p_notes         text default null,
  p_payments      jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale_id uuid;
  v_invoice text;
  v_subtotal numeric(16,2) := 0;
  v_line_discount numeric(16,2) := 0;
  v_cost numeric(16,2) := 0;
  v_revenue numeric(16,2);
  v_tax_rate numeric(6,3);
  v_tax numeric(16,2) := 0;
  v_total numeric(16,2);
  v_paid numeric(16,2) := 0;
  v_item jsonb;
  v_qty numeric(16,3);
  v_price numeric(16,2);
  v_udisc numeric(16,2);
  v_line_sub numeric(16,2);
  v_line_disc numeric(16,2);
  -- product snapshot for the current line
  v_prod_id uuid;
  v_prod_name text;
  v_prod_sku text;
  v_unit_cost numeric(16,2) := 0;
  v_track boolean := false;
  v_stock numeric(16,3) := 0;
  v_method_name text;
  v_method_kind text;
  v_pay jsonb;
  v_is_credit boolean := false;
begin
  if not public.has_min_role(p_business_id, 'sales') then
    raise exception 'forbidden: not a member of this business' using errcode = '42501';
  end if;
  if not public.business_can_write(p_business_id) then
    raise exception 'forbidden: business is suspended' using errcode = '42501';
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'a sale needs at least one item';
  end if;

  select tax_rate into v_tax_rate from public.businesses where id = p_business_id;

  v_invoice := public.next_invoice_no(p_business_id);

  insert into public.sales (
    business_id, invoice_no, customer_id, customer_name, sold_by, sold_at,
    subtotal, discount_total, tax_amount, total, cost_total,
    payment_status, status, method_name, method_kind, is_credit, notes
  ) values (
    p_business_id, v_invoice, p_customer_id, p_customer_name, auth.uid(), p_sold_at,
    0, 0, 0, 0, 0, 'unpaid', 'completed', null, null, false, p_notes
  )
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty    := coalesce((v_item->>'qty')::numeric, 0);
    v_price  := coalesce((v_item->>'unit_price')::numeric, 0);
    v_udisc  := coalesce((v_item->>'unit_discount')::numeric, 0);

    if v_qty <= 0 then
      raise exception 'quantity must be greater than zero';
    end if;

    v_prod_id := null;
    v_prod_name := null;
    v_prod_sku := null;
    v_unit_cost := 0;
    v_track := false;
    v_stock := 0;

    if (v_item->>'product_id') is not null then
      select p.id, p.name, p.sku, p.cost_price, p.track_stock, p.stock_qty
        into v_prod_id, v_prod_name, v_prod_sku, v_unit_cost, v_track, v_stock
      from public.products p
       where p.id = (v_item->>'product_id')::uuid
         and p.business_id = p_business_id
       for update;
      if v_prod_id is null then
        raise exception 'product not found in this business';
      end if;
      if v_track and v_stock < v_qty then
        raise exception 'not enough stock for % (have %, need %)', v_prod_name, v_stock, v_qty;
      end if;
    end if;

    v_line_sub  := round(v_qty * v_price, 2);
    v_line_disc := round(v_qty * v_udisc, 2);

    insert into public.sale_items (
      business_id, sale_id, product_id, name, sku, qty,
      unit_price, unit_discount, unit_cost, line_total, line_cost
    ) values (
      p_business_id, v_sale_id, v_prod_id,
      coalesce(v_item->>'name', v_prod_name, 'Item'),
      coalesce(v_item->>'sku', v_prod_sku),
      v_qty, v_price, v_udisc, v_unit_cost,
      v_line_sub - v_line_disc,
      round(v_qty * v_unit_cost, 2)
    );

    v_subtotal      := v_subtotal + v_line_sub;
    v_line_discount := v_line_discount + v_line_disc;
    v_cost          := v_cost + round(v_qty * v_unit_cost, 2);

    if v_track then
      update public.products
         set stock_qty = stock_qty - v_qty
       where id = v_prod_id;

      insert into public.inventory_movements (
        business_id, product_id, kind, qty_delta, unit_cost,
        reference_type, reference_id, note, created_by
      ) values (
        p_business_id, v_prod_id, 'sale', -v_qty, v_unit_cost,
        'sale', v_sale_id::text, v_invoice, auth.uid()
      );
    end if;
  end loop;

  v_revenue := round(v_subtotal - v_line_discount - coalesce(p_order_discount, 0), 2);
  if v_revenue < 0 then
    raise exception 'discount cannot exceed the sale amount';
  end if;
  v_tax   := round(v_revenue * coalesce(v_tax_rate, 0) / 100.0, 2);
  v_total := round(v_revenue + v_tax, 2);

  -- payments
  for v_pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    if coalesce((v_pay->>'amount')::numeric, 0) <= 0 then continue; end if;
    v_method_name := coalesce(v_pay->>'method_name', 'Cash');
    v_method_kind := coalesce(v_pay->>'method_kind', 'cash');
    if v_method_kind = 'credit' then
      v_is_credit := true;
    end if;
    insert into public.payments (
      business_id, direction, sale_id, amount, paid_at,
      method_name, method_kind, note, payment_kind, created_by
    ) values (
      p_business_id, 'in', v_sale_id, (v_pay->>'amount')::numeric,
      coalesce((v_pay->>'paid_at')::timestamptz, now()),
      v_method_name, v_method_kind, v_pay->>'note', 'sale', auth.uid()
    );
    v_paid := v_paid + (v_pay->>'amount')::numeric;
  end loop;

  if v_paid <= 0 then
    v_is_credit := true;
  end if;

  update public.sales
     set subtotal = v_subtotal,
         discount_total = round(v_line_discount + coalesce(p_order_discount, 0), 2),
         tax_amount = v_tax,
         total = v_total,
         cost_total = v_cost,
         amount_paid = v_paid,
         payment_status = case
           when v_total > 0 and v_paid >= v_total then 'paid'
           when v_paid > 0 then 'partial'
           else 'unpaid'
         end,
         is_credit = v_is_credit,
         method_kind = case when v_is_credit then 'credit' else
           (select method_kind from public.payments where sale_id = v_sale_id order by paid_at desc limit 1) end,
         method_name = (select method_name from public.payments where sale_id = v_sale_id order by paid_at desc limit 1)
   where id = v_sale_id;

  -- credit sales create a receivable so the money can be tracked and chased
  if v_total > v_paid then
    insert into public.debts (
      business_id, direction, party_type, party_id, party_name,
      source, source_id, original_amount, incurred_at, created_by, notes
    ) values (
      p_business_id, 'receivable', 'customer',
      p_customer_id,
      coalesce(p_customer_name,
        (select name from public.customers where id = p_customer_id and business_id = p_business_id),
        'Walk-in customer'),
      'sale', v_sale_id, round(v_total, 2), p_sold_at, auth.uid(),
      'Balance on ' || v_invoice
    );

    update public.payments
       set debt_id = (select id from public.debts where source = 'sale' and source_id = v_sale_id limit 1)
     where sale_id = v_sale_id;
  end if;

  insert into public.audit_logs (business_id, table_name, record_id, action, changes, actor_id)
  values (p_business_id, 'sales', v_sale_id::text, 'insert',
          jsonb_build_object('invoice_no', v_invoice, 'total', v_total, 'cost', v_cost),
          auth.uid());

  return jsonb_build_object(
    'sale_id', v_sale_id,
    'invoice_no', v_invoice,
    'subtotal', v_subtotal,
    'discount_total', round(v_line_discount + coalesce(p_order_discount, 0), 2),
    'tax_amount', v_tax,
    'total', v_total,
    'amount_paid', v_paid,
    'cost_total', v_cost,
    'gross_profit', v_revenue - v_cost,
    'payment_status', case when v_paid >= v_total then 'paid'
                           when v_paid > 0 then 'partial' else 'unpaid' end
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- record_payment against an existing sale (part payment / later settlement)
-- ---------------------------------------------------------------------------
create or replace function public.record_sale_payment(
  p_business_id uuid,
  p_sale_id     uuid,
  p_amount      numeric,
  p_method_name text default 'Cash',
  p_method_kind text default 'cash',
  p_paid_at     timestamptz default now(),
  p_note        text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale public.sales%rowtype;
  v_debt uuid;
  v_out jsonb;
begin
  if not public.has_min_role(p_business_id, 'sales') or not public.business_can_write(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_amount <= 0 then raise exception 'amount must be greater than zero'; end if;

  select * into v_sale from public.sales
   where id = p_sale_id and business_id = p_business_id for update;
  if not found or v_sale.status <> 'completed' then
    raise exception 'sale not found';
  end if;

  select id into v_debt from public.debts
   where source = 'sale' and source_id = p_sale_id and business_id = p_business_id
   order by created_at desc limit 1;

  insert into public.payments (
    business_id, direction, sale_id, debt_id, amount, paid_at,
    method_name, method_kind, note, payment_kind, created_by
  ) values (
    p_business_id, 'in', p_sale_id, v_debt, p_amount, p_paid_at,
    p_method_name, p_method_kind, p_note, 'part_payment', auth.uid()
  );

  insert into public.audit_logs (business_id, table_name, record_id, action, changes, actor_id)
  values (p_business_id, 'sales', p_sale_id::text, 'update',
          jsonb_build_object('payment', p_amount), auth.uid());

  select jsonb_build_object(
    'sale_id', s.id,
    'amount_paid', s.amount_paid,
    'total', s.total,
    'payment_status', s.payment_status
  ) into v_out from public.sales s where s.id = p_sale_id;

  return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- void_sale: reversible, audited, stock restored. Never a hard delete.
-- ---------------------------------------------------------------------------
create or replace function public.void_sale(
  p_business_id uuid,
  p_sale_id     uuid,
  p_reason      text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale public.sales%rowtype;
  v_item public.sale_items%rowtype;
begin
  if not public.has_min_role(p_business_id, 'manager') or not public.business_can_write(p_business_id) then
    raise exception 'forbidden: manager role required' using errcode = '42501';
  end if;

  select * into v_sale from public.sales
   where id = p_sale_id and business_id = p_business_id for update;
  if not found then raise exception 'sale not found'; end if;
  if v_sale.status = 'void' then return jsonb_build_object('sale_id', p_sale_id, 'status', 'void'); end if;

  for v_item in select * from public.sale_items where sale_id = p_sale_id loop
    if v_item.product_id is not null then
      update public.products set stock_qty = stock_qty + v_item.qty
       where id = v_item.product_id and business_id = p_business_id;
      insert into public.inventory_movements (
        business_id, product_id, kind, qty_delta, unit_cost,
        reference_type, reference_id, note, created_by
      ) values (
        p_business_id, v_item.product_id, 'void', v_item.qty, v_item.unit_cost,
        'sale', p_sale_id::text, coalesce(p_reason, 'Sale voided'), auth.uid()
      );
    end if;
  end loop;

  update public.sales
     set status = 'void', voided_at = now(), voided_by = auth.uid(), void_reason = p_reason
   where id = p_sale_id;

  update public.debts set voided_at = now(), status = 'settled'
   where source = 'sale' and source_id = p_sale_id and business_id = p_business_id and amount_paid = 0;

  insert into public.audit_logs (business_id, table_name, record_id, action, changes, actor_id)
  values (p_business_id, 'sales', p_sale_id::text, 'void',
          jsonb_build_object('reason', p_reason), auth.uid());

  return jsonb_build_object('sale_id', p_sale_id, 'status', 'void');
end;
$$;

-- ---------------------------------------------------------------------------
-- record_expense (operating expense only - never stock)
-- ---------------------------------------------------------------------------
create or replace function public.record_expense(
  p_business_id  uuid,
  p_amount       numeric,
  p_category_id  uuid default null,
  p_description  text default null,
  p_spent_at     timestamptz default now(),
  p_recurrence   text default 'none',
  p_receipt_url  text default null,
  p_paid_by      text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_next timestamptz;
begin
  if not public.has_min_role(p_business_id, 'manager') or not public.business_can_write(p_business_id) then
    raise exception 'forbidden: manager role required' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'expense amount must be greater than zero';
  end if;

  if p_recurrence = 'weekly' then v_next := p_spent_at + interval '7 days';
  elsif p_recurrence = 'monthly' then v_next := p_spent_at + interval '1 month';
  elsif p_recurrence = 'yearly' then v_next := p_spent_at + interval '1 year';
  elsif p_recurrence = 'daily' then v_next := p_spent_at + interval '1 day';
  else v_next := null; end if;

  insert into public.expenses (
    business_id, category_id, category_name, amount, description, spent_at,
    recurrence, next_due_at, receipt_url, paid_by, created_by
  ) values (
    p_business_id, p_category_id,
    (select name from public.categories where id = p_category_id and business_id = p_business_id),
    p_amount, p_description, p_spent_at, p_recurrence, v_next, p_receipt_url, p_paid_by, auth.uid()
  )
  returning id into v_id;

  insert into public.audit_logs (business_id, table_name, record_id, action, changes, actor_id)
  values (p_business_id, 'expenses', v_id::text, 'insert',
          jsonb_build_object('amount', p_amount, 'recurrence', p_recurrence), auth.uid());

  return (select jsonb_build_object('id', id, 'amount', amount, 'spent_at', spent_at,
                                    'category_name', category_name)
            from public.expenses where id = v_id);
end;
$$;

create or replace function public.void_expense(p_business_id uuid, p_expense_id uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_id uuid;
begin
  if not public.has_min_role(p_business_id, 'manager') or not public.business_can_write(p_business_id) then
    raise exception 'forbidden: manager role required' using errcode = '42501';
  end if;

  update public.expenses
     set status = 'void', voided_at = now(), voided_by = auth.uid(), void_reason = p_reason
   where id = p_expense_id and business_id = p_business_id and status = 'recorded'
   returning id into v_id;

  if v_id is null then raise exception 'expense not found or already voided'; end if;

  insert into public.audit_logs (business_id, table_name, record_id, action, changes, actor_id)
  values (p_business_id, 'expenses', p_expense_id::text, 'void',
          jsonb_build_object('reason', p_reason), auth.uid());

  return jsonb_build_object('id', v_id, 'status', 'void');
end;
$$;

-- ---------------------------------------------------------------------------
-- restock: buying stock. Creates inventory movement + optional supplier debt.
-- NOT an expense - cost only reaches the P&L when the item is sold.
-- ---------------------------------------------------------------------------
create or replace function public.restock(
  p_business_id   uuid,
  p_product_id    uuid,
  p_qty           numeric,
  p_unit_cost     numeric default null,
  p_supplier_id   uuid default null,
  p_supplier_name text default null,
  p_paid_amount   numeric default 0,
  p_due_date      timestamptz default null,
  p_purchased_at  timestamptz default now(),
  p_notes         text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product public.products%rowtype;
  v_unit numeric(16,2);
  v_total numeric(16,2);
  v_purchase_id uuid;
  v_debt_id uuid;
  v_new_qty numeric(16,3);
begin
  if not public.has_min_role(p_business_id, 'manager') or not public.business_can_write(p_business_id) then
    raise exception 'forbidden: manager role required' using errcode = '42501';
  end if;
  if p_qty is null or p_qty <= 0 then raise exception 'quantity must be greater than zero'; end if;

  select * into v_product from public.products
   where id = p_product_id and business_id = p_business_id for update;
  if not found then raise exception 'product not found'; end if;

  v_unit := coalesce(p_unit_cost, v_product.cost_price);
  v_total := round(p_qty * v_unit, 2);

  insert into public.purchases (
    business_id, supplier_id, supplier_name, product_id, product_name,
    qty, unit_cost, total, paid_amount, purchased_at, notes, created_by
  ) values (
    p_business_id, p_supplier_id,
    coalesce(p_supplier_name, (select name from public.suppliers where id = p_supplier_id and business_id = p_business_id)),
    p_product_id, v_product.name, p_qty, v_unit, v_total,
    least(coalesce(p_paid_amount, 0), v_total), p_purchased_at, p_notes, auth.uid()
  )
  returning id into v_purchase_id;

  v_new_qty := v_product.stock_qty + p_qty;
  update public.products
     set stock_qty = v_new_qty,
         cost_price = case when v_new_qty > 0
                       then round(((v_product.stock_qty * v_product.cost_price) + v_total) / v_new_qty, 2)
                       else v_unit end
   where id = p_product_id;

  insert into public.inventory_movements (
    business_id, product_id, kind, qty_delta, unit_cost,
    reference_type, reference_id, note, created_by
  ) values (
    p_business_id, p_product_id, 'restock', p_qty, v_unit,
    'purchase', v_purchase_id::text, p_notes, auth.uid()
  );

  if coalesce(p_paid_amount, 0) > 0 then
    insert into public.payments (
      business_id, direction, purchase_id, amount, paid_at,
      method_name, method_kind, note, payment_kind, created_by
    ) values (
      p_business_id, 'out', v_purchase_id, least(p_paid_amount, v_total), p_purchased_at,
      'Cash', 'cash', 'Stock purchase', 'purchase', auth.uid()
    );
  end if;

  if v_total - least(coalesce(p_paid_amount, 0), v_total) > 0 then
    insert into public.debts (
      business_id, direction, party_type, party_id, party_name,
      source, source_id, original_amount, incurred_at, due_date, created_by, notes
    ) values (
      p_business_id, 'payable', 'supplier',
      p_supplier_id,
      coalesce(p_supplier_name,
        (select name from public.suppliers where id = p_supplier_id and business_id = p_business_id),
        'Supplier'),
      'purchase', v_purchase_id, round(v_total, 2),
      p_purchased_at, p_due_date, auth.uid(),
      'Stock purchase ' || v_product.name
    ) returning id into v_debt_id;

    update public.payments set debt_id = v_debt_id where purchase_id = v_purchase_id;
  end if;

  insert into public.audit_logs (business_id, table_name, record_id, action, changes, actor_id)
  values (p_business_id, 'purchases', v_purchase_id::text, 'insert',
          jsonb_build_object('product', v_product.name, 'qty', p_qty, 'total', v_total), auth.uid());

  return jsonb_build_object(
    'purchase_id', v_purchase_id,
    'product_id', p_product_id,
    'new_stock', v_new_qty,
    'total', v_total,
    'debt_id', v_debt_id
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- adjust_stock: corrections with a reason (audit trail, not a silent edit)
-- ---------------------------------------------------------------------------
create or replace function public.adjust_stock(
  p_business_id uuid,
  p_product_id  uuid,
  p_delta       numeric,
  p_reason      text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_product public.products%rowtype;
begin
  if not public.has_min_role(p_business_id, 'manager') or not public.business_can_write(p_business_id) then
    raise exception 'forbidden: manager role required' using errcode = '42501';
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 3 then
    raise exception 'a reason is required for a stock adjustment';
  end if;

  select * into v_product from public.products
   where id = p_product_id and business_id = p_business_id for update;
  if not found then raise exception 'product not found'; end if;
  if v_product.stock_qty + p_delta < 0 then
    raise exception 'adjustment would make stock negative';
  end if;

  update public.products set stock_qty = stock_qty + p_delta where id = p_product_id;

  insert into public.inventory_movements (
    business_id, product_id, kind, qty_delta, unit_cost,
    reference_type, note, created_by
  ) values (
    p_business_id, p_product_id, 'adjustment', p_delta, v_product.cost_price,
    'manual', p_reason, auth.uid()
  );

  insert into public.audit_logs (business_id, table_name, record_id, action, changes, actor_id)
  values (p_business_id, 'products', p_product_id::text, 'update',
          jsonb_build_object('stock_delta', p_delta, 'reason', p_reason), auth.uid());

  return jsonb_build_object('product_id', p_product_id, 'stock_qty', v_product.stock_qty + p_delta);
end;
$$;

-- ---------------------------------------------------------------------------
-- pay_debt: money in (receivable) or money out (payable).
-- Explicitly NOT a sale and NOT an expense.
-- ---------------------------------------------------------------------------
create or replace function public.pay_debt(
  p_business_id uuid,
  p_debt_id     uuid,
  p_amount      numeric,
  p_method_name text default 'Cash',
  p_method_kind text default 'cash',
  p_paid_at     timestamptz default now(),
  p_note        text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_debt public.debts%rowtype;
  v_direction text;
  v_remaining numeric(16,2);
  v_payment_id uuid;
  v_out jsonb;
begin
  if not public.has_min_role(p_business_id, 'sales') or not public.business_can_write(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'amount must be greater than zero'; end if;

  select * into v_debt from public.debts
   where id = p_debt_id and business_id = p_business_id and voided_at is null
   for update;
  if not found then raise exception 'debt not found'; end if;

  v_remaining := v_debt.original_amount - v_debt.amount_paid;
  if p_amount > v_remaining then
    raise exception 'payment (%) is more than the balance (%)', p_amount, v_remaining;
  end if;

  v_direction := case when v_debt.direction = 'receivable' then 'in' else 'out' end;

  insert into public.payments (
    business_id, direction, debt_id, sale_id, amount, paid_at,
    method_name, method_kind, note, payment_kind, created_by
  ) values (
    p_business_id, v_direction, v_debt.id, v_debt.source_id, p_amount, p_paid_at,
    p_method_name, p_method_kind, p_note, 'debt_repayment', auth.uid()
  )
  returning id into v_payment_id;

  insert into public.audit_logs (business_id, table_name, record_id, action, changes, actor_id)
  values (p_business_id, 'debts', v_debt.id::text, 'update',
          jsonb_build_object('payment', p_amount, 'direction', v_direction), auth.uid());

  select jsonb_build_object(
    'debt_id', id, 'amount_paid', amount_paid, 'original_amount', original_amount,
    'balance', original_amount - amount_paid, 'status', status
  ) into v_out from public.debts where id = v_debt.id;

  return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- create_debt: manual customer/supplier debt
-- ---------------------------------------------------------------------------
create or replace function public.create_debt(
  p_business_id  uuid,
  p_direction    text,
  p_party_name   text,
  p_amount       numeric,
  p_due_date     timestamptz default null,
  p_party_phone  text default null,
  p_notes        text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_id uuid;
begin
  if not public.has_min_role(p_business_id, 'sales') or not public.business_can_write(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_direction not in ('receivable','payable') then raise exception 'bad direction'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'amount must be greater than zero'; end if;
  if p_party_name is null or char_length(trim(p_party_name)) = 0 then raise exception 'who owes the money?'; end if;

  insert into public.debts (
    business_id, direction, party_type, party_name, party_phone,
    source, original_amount, due_date, notes, created_by
  ) values (
    p_business_id, p_direction,
    case when p_direction = 'receivable' then 'customer' else 'supplier' end,
    trim(p_party_name), p_party_phone, 'manual', p_amount, p_due_date, p_notes, auth.uid()
  )
  returning id into v_id;

  insert into public.audit_logs (business_id, table_name, record_id, action, changes, actor_id)
  values (p_business_id, 'debts', v_id::text, 'insert',
          jsonb_build_object('amount', p_amount, 'direction', p_direction), auth.uid());

  return (select jsonb_build_object('id', id, 'direction', direction, 'original_amount', original_amount,
                                    'due_date', due_date, 'party_name', party_name)
            from public.debts where id = v_id);
end;
$$;

-- supabase/migrations/0006_reports.sql
-- ============================================================================
-- BizLedger · 0006 reporting RPCs
-- Profit-producing numbers are only ever returned to Manager/Owner roles.
-- The check happens INSIDE the database function, so calling it directly
-- with a sales-staff JWT fails just the same as calling it from the UI.
-- ============================================================================

create or replace function public.require_role(p_business_id uuid, p_min text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden: not a member of this business' using errcode = '42501';
  end if;
  if not public.has_min_role(p_business_id, p_min) then
    raise exception 'forbidden: requires the % role', p_min using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- dashboard_summary: headline numbers for a date range + previous period
-- ---------------------------------------------------------------------------
create or replace function public.dashboard_summary(
  p_business_id uuid,
  p_from timestamptz,
  p_to   timestamptz
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
  v_is_manager boolean;
  v_span interval;
  v_prev_from timestamptz;
  v_prev_to timestamptz;
  v_prev_sales numeric(16,2);
  v_prev_expenses numeric(16,2);
  v_prev_cash numeric(16,2);
  v_prev_gross numeric(16,2);
  v_out jsonb;
begin
  select public.business_role(p_business_id) into v_role;
  if v_role is null and not public.is_super_admin() then
    raise exception 'forbidden: not a member of this business' using errcode = '42501';
  end if;
  v_is_manager := public.has_min_role(p_business_id, 'manager');

  v_span := greatest(coalesce(p_to, now()) - coalesce(p_from, now()), interval '1 second');
  v_prev_to := coalesce(p_from, now());
  v_prev_from := v_prev_to - v_span;

  select
    coalesce(sum(s.total - s.tax_amount), 0),
    coalesce(sum(s.cost_total), 0),
    coalesce(sum(case when s.is_credit then s.total - s.tax_amount - s.amount_paid else 0 end), 0)
  into v_prev_sales, v_prev_gross, v_prev_cash
  from public.sales s
  where s.business_id = p_business_id and s.status = 'completed'
    and s.sold_at >= v_prev_from and s.sold_at < v_prev_to;

  v_prev_gross := v_prev_sales - v_prev_gross;

  select coalesce(sum(e.amount), 0) into v_prev_expenses
  from public.expenses e
  where e.business_id = p_business_id and e.status = 'recorded'
    and e.spent_at >= v_prev_from and e.spent_at < v_prev_to;

  select jsonb_build_object(
    'business_id', p_business_id,
    'from', p_from,
    'to', p_to,
    'currency', b.currency,
    'currency_symbol', b.currency_symbol,
    'role', v_role,

    -- current period
    'sales_total', cur.sales_total,
    'cost_of_goods', case when v_is_manager then cur.cost_total else null end,
    'gross_profit', case when v_is_manager then cur.sales_total - cur.cost_total else null end,
    'expenses_total', case when v_is_manager then cur.expenses_total else null end,
    'net_profit', case when v_is_manager then cur.sales_total - cur.cost_total - cur.expenses_total else null end,
    'cash_received', cur.cash_received,
    'credit_sales_outstanding', cur.credit_outstanding,
    'sales_count', cur.sales_count,
    'avg_sale', case when cur.sales_count > 0 then round(cur.sales_total / cur.sales_count, 2) else 0 end,

    -- money owed
    'owed_to_me', cur.owed_to_me,
    'owed_to_me_overdue', cur.owed_to_me_overdue,
    'i_owe', cur.i_owe,
    'i_owe_overdue', cur.i_owe_overdue,
    'low_stock_count', cur.low_stock_count,

    -- previous period (for the comparison strip)
    'previous', jsonb_build_object(
      'sales_total', v_prev_sales,
      'gross_profit', case when v_is_manager then v_prev_gross else null end,
      'expenses_total', case when v_is_manager then v_prev_expenses else null end,
      'net_profit', case when v_is_manager then v_prev_gross - v_prev_expenses else null end,
      'cash_received', v_prev_cash
    ),
    'previous_from', v_prev_from,
    'previous_to', v_prev_to
  )
  into v_out
  from public.businesses b,
  lateral (
    select
      coalesce((select sum(s.total - s.tax_amount) from public.sales s
                 where s.business_id = b.id and s.status = 'completed'
                   and s.sold_at >= p_from and s.sold_at < p_to), 0) as sales_total,
      coalesce((select sum(s.cost_total) from public.sales s
                 where s.business_id = b.id and s.status = 'completed'
                   and s.sold_at >= p_from and s.sold_at < p_to), 0) as cost_total,
      coalesce((select sum(e.amount) from public.expenses e
                 where e.business_id = b.id and e.status = 'recorded'
                   and e.spent_at >= p_from and e.spent_at < p_to), 0) as expenses_total,
      coalesce((select sum(p.amount) from public.payments p
                 where p.business_id = b.id and p.direction = 'in' and p.voided_at is null
                   and p.paid_at >= p_from and p.paid_at < p_to), 0) as cash_received,
      coalesce((select sum(s.total - s.tax_amount - s.amount_paid) from public.sales s
                 where s.business_id = b.id and s.status = 'completed' and s.is_credit
                   and s.sold_at >= p_from and s.sold_at < p_to), 0) as credit_outstanding,
      coalesce((select count(*) from public.sales s
                 where s.business_id = b.id and s.status = 'completed'
                   and s.sold_at >= p_from and s.sold_at < p_to), 0) as sales_count,
      coalesce((select sum(d.original_amount - d.amount_paid) from public.debts d
                 where d.business_id = b.id and d.direction = 'receivable'
                   and d.status <> 'settled' and d.voided_at is null), 0) as owed_to_me,
      coalesce((select sum(d.original_amount - d.amount_paid) from public.debts d
                 where d.business_id = b.id and d.direction = 'receivable'
                   and d.status <> 'settled' and d.voided_at is null
                   and d.due_date is not null and d.due_date < now()), 0) as owed_to_me_overdue,
      coalesce((select sum(d.original_amount - d.amount_paid) from public.debts d
                 where d.business_id = b.id and d.direction = 'payable'
                   and d.status <> 'settled' and d.voided_at is null), 0) as i_owe,
      coalesce((select sum(d.original_amount - d.amount_paid) from public.debts d
                 where d.business_id = b.id and d.direction = 'payable'
                   and d.status <> 'settled' and d.voided_at is null
                   and d.due_date is not null and d.due_date < now()), 0) as i_owe_overdue,
      coalesce((select count(*) from public.products p
                 where p.business_id = b.id and p.is_active and p.track_stock
                   and p.stock_qty <= p.low_stock_threshold), 0) as low_stock_count
  ) cur
  where b.id = p_business_id;

  return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- profit_and_loss (Manager/Owner only)
-- ---------------------------------------------------------------------------
create or replace function public.profit_and_loss(
  p_business_id uuid,
  p_from timestamptz,
  p_to   timestamptz
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_out jsonb;
begin
  perform public.require_role(p_business_id, 'manager');

  select jsonb_build_object(
    'revenue', coalesce(sum(s.total - s.tax_amount), 0),
    'tax_collected', coalesce(sum(s.tax_amount), 0),
    'cogs', coalesce(sum(s.cost_total), 0),
    'gross_profit', coalesce(sum(s.total - s.tax_amount), 0) - coalesce(sum(s.cost_total), 0),
    'sales_count', count(*),
    'voided_count', coalesce((select count(*) from public.sales v
                               where v.business_id = p_business_id and v.status = 'void'
                                 and v.sold_at >= p_from and v.sold_at < p_to), 0),
    'expenses', coalesce((select sum(e.amount) from public.expenses e
                           where e.business_id = p_business_id and e.status = 'recorded'
                             and e.spent_at >= p_from and e.spent_at < p_to), 0),
    'expense_breakdown', coalesce((
      select jsonb_agg(jsonb_build_object(
               'category', coalesce(e.category_name, 'Uncategorised'),
               'amount', e.total, 'count', e.cnt) order by e.total desc)
      from (
        select coalesce(e.category_name, 'Uncategorised') as category_name,
               sum(e.amount) as total, count(*) as cnt
        from public.expenses e
        where e.business_id = p_business_id and e.status = 'recorded'
          and e.spent_at >= p_from and e.spent_at < p_to
        group by 1
      ) e
    ), '[]'::jsonb),
    'by_day', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', to_char(d.day, 'YYYY-MM-DD'),
               'revenue', d.revenue, 'cogs', d.cogs, 'expenses', d.expenses,
               'net', d.revenue - d.cogs - d.expenses) order by d.day)
      from (
        select date_trunc('day', s.sold_at) as day,
               sum(s.total - s.tax_amount) as revenue,
               sum(s.cost_total) as cogs,
               0::numeric as expenses
        from public.sales s
        where s.business_id = p_business_id and s.status = 'completed'
          and s.sold_at >= p_from and s.sold_at < p_to
        group by 1
        union all
        select date_trunc('day', e.spent_at), 0, 0, sum(e.amount)
        from public.expenses e
        where e.business_id = p_business_id and e.status = 'recorded'
          and e.spent_at >= p_from and e.spent_at < p_to
        group by 1
      ) d
      group by d.day
    ), '[]'::jsonb)
  )
  into v_out
  from public.sales s
  where s.business_id = p_business_id and s.status = 'completed'
    and s.sold_at >= p_from and s.sold_at < p_to;

  v_out := v_out || jsonb_build_object(
    'net_profit', (v_out->>'gross_profit')::numeric - (v_out->>'expenses')::numeric,
    'from', p_from, 'to', p_to
  );

  return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- cash_flow (Manager/Owner only) - cash basis, inventory purchases included
-- as cash out but never as an expense
-- ---------------------------------------------------------------------------
create or replace function public.cash_flow(
  p_business_id uuid,
  p_from timestamptz,
  p_to   timestamptz
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_out jsonb;
begin
  perform public.require_role(p_business_id, 'manager');

  select jsonb_build_object(
    'cash_in', coalesce(sum(case when p.direction = 'in' then p.amount else 0 end), 0),
    'cash_out', coalesce(sum(case when p.direction = 'out' then p.amount else 0 end), 0),
    'net_cash', coalesce(sum(case when p.direction = 'in' then p.amount else -p.amount end), 0),
    'from_sales', coalesce((select sum(p.amount) from public.payments p
                             where p.business_id = p_business_id and p.direction = 'in'
                               and p.payment_kind in ('sale','part_payment') and p.voided_at is null
                               and p.paid_at >= p_from and p.paid_at < p_to), 0),
    'from_debt_repayments', coalesce((select sum(p.amount) from public.payments p
                             where p.business_id = p_business_id and p.direction = 'in'
                               and p.payment_kind = 'debt_repayment' and p.voided_at is null
                               and p.paid_at >= p_from and p.paid_at < p_to), 0),
    'on_stock', coalesce((select sum(p.amount) from public.payments p
                             where p.business_id = p_business_id and p.direction = 'out'
                               and p.payment_kind = 'purchase' and p.voided_at is null
                               and p.paid_at >= p_from and p.paid_at < p_to), 0),
    'to_suppliers', coalesce((select sum(p.amount) from public.payments p
                             where p.business_id = p_business_id and p.direction = 'out'
                               and p.payment_kind = 'debt_repayment' and p.voided_at is null
                               and p.paid_at >= p_from and p.paid_at < p_to), 0),
    'by_day', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', to_char(d.day, 'YYYY-MM-DD'),
               'in', d.cin, 'out', d.cout,
               'net', d.cin - d.cout) order by d.day)
      from (
        select date_trunc('day', p.paid_at) as day,
               sum(case when p.direction = 'in' then p.amount else 0 end) as cin,
               sum(case when p.direction = 'out' then p.amount else 0 end) as cout
        from public.payments p
        where p.business_id = p_business_id and p.voided_at is null
          and p.paid_at >= p_from and p.paid_at < p_to
        group by 1
      ) d
    ), '[]'::jsonb),
    'from', p_from, 'to', p_to
  )
  into v_out
  from public.payments p
  where p.business_id = p_business_id and p.voided_at is null
    and p.paid_at >= p_from and p.paid_at < p_to;

  return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- best_sellers (Manager/Owner only - exposes cost/profit per product)
-- ---------------------------------------------------------------------------
create or replace function public.best_sellers(
  p_business_id uuid,
  p_from timestamptz,
  p_to   timestamptz,
  p_limit int default 10
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_out jsonb;
begin
  perform public.require_role(p_business_id, 'manager');

  select jsonb_agg(jsonb_build_object(
           'product_id', x.product_id,
           'name', x.name,
           'qty', x.qty,
           'revenue', x.revenue,
           'profit', x.revenue - x.cost,
           'orders', x.orders) order by x.revenue desc)
  into v_out
  from (
    select coalesce(si.product_id::text, si.name::text) as product_id,
           si.name,
           sum(si.qty) as qty,
           sum(si.line_total) as revenue,
           sum(si.line_cost) as cost,
           count(distinct si.sale_id) as orders
    from public.sale_items si
    join public.sales s on s.id = si.sale_id
    where si.business_id = p_business_id and s.status = 'completed'
      and s.sold_at >= p_from and s.sold_at < p_to
    group by 1, 2
    order by sum(si.line_total) desc
    limit greatest(coalesce(p_limit, 10), 1)
  ) x;

  return coalesce(v_out, '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- expense_breakdown (Manager/Owner only)
-- ---------------------------------------------------------------------------
create or replace function public.expense_breakdown(
  p_business_id uuid,
  p_from timestamptz,
  p_to   timestamptz
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_out jsonb;
begin
  perform public.require_role(p_business_id, 'manager');

  select coalesce(jsonb_agg(jsonb_build_object(
           'category', x.category, 'amount', x.amount, 'count', x.cnt) order by x.amount desc), '[]'::jsonb)
  into v_out
  from (
    select coalesce(e.category_name, 'Uncategorised') as category,
           sum(e.amount) as amount,
           count(*) as cnt
    from public.expenses e
    where e.business_id = p_business_id and e.status = 'recorded'
      and e.spent_at >= p_from and e.spent_at < p_to
    group by 1
  ) x;

  return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- low_stock (all roles - it contains no cost data)
-- ---------------------------------------------------------------------------
create or replace function public.low_stock(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_out jsonb;
begin
  if not public.is_business_member(p_business_id) and not public.is_super_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'name', p.name, 'stock_qty', p.stock_qty,
           'low_stock_threshold', p.low_stock_threshold,
           'selling_price', p.selling_price) order by (p.stock_qty / greatest(p.low_stock_threshold, 1))), '[]'::jsonb)
  into v_out
  from public.products p
  where p.business_id = p_business_id and p.is_active and p.track_stock
    and p.stock_qty <= p.low_stock_threshold;

  return v_out;
end;
$$;

-- supabase/migrations/0007_templates.sql
-- ============================================================================
-- BizLedger · 0007 signup, templates, onboarding seed data
-- ============================================================================

-- auto-create a profile row for every auth user
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, phone)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
          new.phone)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- default seed data per template
-- ---------------------------------------------------------------------------
create or replace function public.apply_template(p_business_id uuid, p_template text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cats text[];
  v_units text[];
  v_methods jsonb;
  v_products jsonb;
  v_cat text;
  v_cat_id uuid;
  v_unit text;
  v_unit_id uuid;
  v_m jsonb;
  v_p jsonb;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  case p_template
    when 'restaurant' then
      v_cats := array['Food','Drinks','Staff wages','Rent','Utilities','Transport','Other'];
      v_units := array['plate','plate(s)','cup','bottle','packet','hour'];
      v_products := '[
        {"name":"Jollof rice","price":2500,"cost":1200,"track":true,"qty":50,"threshold":10},
        {"name":"Fried rice","price":2800,"cost":1400,"track":true,"qty":50,"threshold":10},
        {"name":"Chicken","price":1500,"cost":800,"track":true,"qty":30,"threshold":5},
        {"name":"Malt","price":800,"cost":450,"track":true,"qty":48,"threshold":12},
        {"name":"Bottled water","price":500,"cost":250,"track":true,"qty":60,"threshold":12},
        {"name":"Delivery service","price":1000,"cost":0,"track":false,"qty":0,"threshold":0}
      ]'::jsonb;
    when 'salon' then
      v_cats := array['Products','Tools','Staff wages','Rent','Utilities','Transport','Other'];
      v_units := array['session','hour','piece','pack'];
      v_products := '[
        {"name":"Haircut","price":3000,"cost":300,"track":false,"qty":0,"threshold":0},
        {"name":"Barbing","price":2500,"cost":250,"track":false,"qty":0,"threshold":0},
        {"name":"Manicure","price":4000,"cost":600,"track":false,"qty":0,"threshold":0},
        {"name":"Wig revamp","price":15000,"cost":4000,"track":false,"qty":0,"threshold":0},
        {"name":"Hair cream","price":3500,"cost":1800,"track":true,"qty":20,"threshold":5},
        {"name":"Shampoo","price":4500,"cost":2200,"track":true,"qty":15,"threshold":4}
      ]'::jsonb;
    when 'pharmacy' then
      v_cats := array['Drugs','Supplements','Rent','Utilities','Transport','Staff wages','Other'];
      v_units := array['tablet','capsule','bottle','pack','syrup'];
      v_products := '[
        {"name":"Paracetamol 500mg","price":1500,"cost":700,"track":true,"qty":100,"threshold":20},
        {"name":"Ibuprofen 400mg","price":2000,"cost":950,"track":true,"qty":80,"threshold":20},
        {"name":"Amoxil 500mg","price":3500,"cost":1800,"track":true,"qty":60,"threshold":15},
        {"name":"ORS sachet","price":700,"cost":300,"track":true,"qty":120,"threshold":30},
        {"name":"Vitamin C","price":4000,"cost":2000,"track":true,"qty":40,"threshold":10},
        {"name":"Blood pressure check","price":1000,"cost":0,"track":false,"qty":0,"threshold":0}
      ]'::jsonb;
    when 'services' then
      v_cats := array['Subcontractors','Software','Transport','Marketing','Rent','Utilities','Other'];
      v_units := array['hour','day','job','item'];
      v_products := '[
        {"name":"Consultation","price":20000,"cost":0,"track":false,"qty":0,"threshold":0},
        {"name":"Installation","price":35000,"cost":0,"track":false,"qty":0,"threshold":0},
        {"name":"Maintenance visit","price":15000,"cost":0,"track":false,"qty":0,"threshold":0},
        {"name":"Spare part","price":8000,"cost":4500,"track":true,"qty":25,"threshold":5}
      ]'::jsonb;
    else -- retail
      v_cats := array['Stock','Rent','Utilities','Transport','Staff wages','Marketing','Other'];
      v_units := array['piece','pack','carton','kg','litre'];
      v_products := '[
        {"name":"Sample product A","price":5000,"cost":3000,"track":true,"qty":40,"threshold":8},
        {"name":"Sample product B","price":2500,"cost":1200,"track":true,"qty":60,"threshold":10},
        {"name":"Sample product C","price":12000,"cost":7500,"track":true,"qty":20,"threshold":5},
        {"name":"Airtime top-up","price":1000,"cost":970,"track":true,"qty":100,"threshold":20},
        {"name":"Delivery","price":2000,"cost":0,"track":false,"qty":0,"threshold":0}
      ]'::jsonb;
  end case;

  v_methods := '[
    {"name":"Cash","kind":"cash"},
    {"name":"Bank transfer","kind":"transfer"},
    {"name":"POS","kind":"pos"},
    {"name":"Credit","kind":"credit"}
  ]'::jsonb;

  foreach v_cat in array v_cats loop
    insert into public.categories (business_id, name, kind, sort_order)
    values (p_business_id, v_cat, 'expense', 0)
    on conflict (business_id, kind, name) do nothing;
  end loop;

  foreach v_unit in array v_units loop
    insert into public.units (business_id, name, sort_order)
    values (p_business_id, v_unit, 0)
    on conflict (business_id, name) do nothing;
  end loop;

  for v_m in select * from jsonb_array_elements(v_methods) loop
    insert into public.payment_methods (business_id, name, kind, sort_order)
    values (p_business_id, v_m->>'name', v_m->>'kind', 0)
    on conflict (business_id, name) do nothing;
  end loop;

  insert into public.categories (business_id, name, kind, sort_order) values
    (p_business_id, 'Sales', 'sale', 0),
    (p_business_id, 'Services', 'sale', 1),
    (p_business_id, 'General', 'product', 0)
  on conflict (business_id, kind, name) do nothing;

  v_cat_id := (select id from public.categories where business_id = p_business_id and kind = 'expense' and name in ('Stock','Drugs','Food','Products','Subcontractors') limit 1);
  v_unit_id := (select id from public.units where business_id = p_business_id limit 1);

  for v_p in select * from jsonb_array_elements(v_products) loop
    insert into public.products (
      business_id, name, type, category_id, unit_id, cost_price, selling_price,
      track_stock, stock_qty, low_stock_threshold, opening_stock_cost, created_by
    ) values (
      p_business_id, v_p->>'name',
      case when (v_p->>'track')::boolean then 'product' else 'service' end,
      v_cat_id, v_unit_id,
      (v_p->>'cost')::numeric, (v_p->>'price')::numeric,
      (v_p->>'track')::boolean, (v_p->>'qty')::numeric, (v_p->>'threshold')::numeric,
      case when (v_p->>'track')::boolean then (v_p->>'cost')::numeric * (v_p->>'qty')::numeric else null end,
      auth.uid()
    );

    if (v_p->>'track')::boolean and (v_p->>'qty')::numeric > 0 then
      insert into public.inventory_movements (business_id, product_id, kind, qty_delta, unit_cost, note, created_by)
      values (p_business_id, (select id from public.products where business_id = p_business_id and name = v_p->>'name' limit 1),
              'opening', (v_p->>'qty')::numeric, (v_p->>'cost')::numeric, 'Opening stock from template', auth.uid());
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- create_business: signup in one transaction
-- ---------------------------------------------------------------------------
create or replace function public.create_business(
  p_name     text,
  p_template text default 'retail',
  p_slug     text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_slug text;
  v_n int := 0;
begin
  if auth.uid() is null then
    raise exception 'you must be signed in' using errcode = '42501';
  end if;
  if p_name is null or char_length(trim(p_name)) = 0 then
    raise exception 'business name is required';
  end if;

  v_slug := coalesce(nullif(trim(p_slug), ''),
    regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '-', 'g'));

  -- make the slug unique for this owner
  while exists (select 1 from public.businesses where slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := regexp_replace(coalesce(nullif(trim(p_slug), ''),
      regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '-', 'g')), '-\d+$', '') || '-' || v_n;
  end loop;

  insert into public.businesses (owner_id, name, slug, template, trial_ends_at, status)
  values (auth.uid(), trim(p_name), v_slug, p_template, now() + interval '14 days', 'trial')
  returning id into v_id;

  insert into public.business_members (business_id, user_id, role)
  values (v_id, auth.uid(), 'owner')
  on conflict do nothing;

  insert into public.subscriptions (business_id, plan_code, status, trial_ends_at,
                                    current_period_start, current_period_end)
  values (v_id, 'trial', 'trial', now() + interval '14 days', now(), now() + interval '14 days');

  perform public.apply_template(v_id, p_template);

  insert into public.audit_logs (business_id, table_name, record_id, action, changes, actor_id)
  values (v_id, 'businesses', v_id::text, 'insert',
          jsonb_build_object('name', p_name, 'template', p_template), auth.uid());

  return jsonb_build_object('id', v_id, 'slug', v_slug, 'name', p_name, 'template', p_template);
end;
$$;

-- ---------------------------------------------------------------------------
-- sample data for demos and tests
-- ---------------------------------------------------------------------------
create or replace function public.seed_sample_data(p_business_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prod uuid;
  v_sale jsonb;
  v_i int;
  v_cust uuid;
begin
  if not public.has_min_role(p_business_id, 'manager') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  insert into public.customers (business_id, name, phone, created_by)
  values (p_business_id, 'Adaeze Obi', '+2348012345678', auth.uid()),
         (p_business_id, 'Tunde Bello', '+2348098765432', auth.uid())
  returning id into v_cust;

  for v_i in 1..12 loop
    select id into v_prod from public.products
     where business_id = p_business_id and track_stock and is_active
     order by random() limit 1;

    if v_prod is not null then
      v_sale := public.record_sale(
        p_business_id,
        jsonb_build_array(jsonb_build_object(
          'product_id', v_prod,
          'name', (select name from public.products where id = v_prod),
          'qty', 1 + (v_i % 3),
          'unit_price', (select selling_price from public.products where id = v_prod),
          'unit_discount', 0
        )),
        case when v_i % 3 = 0 then v_cust else null end,
        case when v_i % 3 = 0 then 'Adaeze Obi' else null end,
        0,
        now() - (v_i || ' days')::interval,
        null,
        case when v_i % 3 = 0 then
          jsonb_build_array(jsonb_build_object('amount', 0, 'method_name', 'Credit', 'method_kind', 'credit'))
        else
          jsonb_build_array(jsonb_build_object(
            'amount', (select (selling_price * (1 + (v_i % 3))) from public.products where id = v_prod),
            'method_name', case when v_i % 2 = 0 then 'Bank transfer' else 'Cash' end,
            'method_kind', case when v_i % 2 = 0 then 'transfer' else 'cash' end))
        end
      );
    end if;
  end loop;

  perform public.record_expense(p_business_id, 15000, null, 'Transport', now() - interval '2 days');
  perform public.record_expense(p_business_id, 45000, null, 'Shop rent', now() - interval '6 days');
  perform public.record_expense(p_business_id, 8000, null, 'Airtime and data', now() - interval '1 day', 'monthly');

  return jsonb_build_object('business_id', p_business_id, 'status', 'seeded');
end;
$$;

-- supabase/migrations/0008_product_costs.sql
-- ============================================================================
-- BizLedger · 0008 product costs (role-gated cost reads for Inventory)
-- products.cost_price / opening_stock_cost are revoked from browser clients
-- by 0002_catalog.sql. Inventory screens still need the current cost for
-- managers and owners, so it is exposed here - and only here - for callers
-- with the manager role or higher.
-- ============================================================================

create or replace function public.product_costs(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_out jsonb;
begin
  perform public.require_role(p_business_id, 'manager');

  select coalesce(jsonb_agg(jsonb_build_object(
           'product_id', p.id,
           'cost_price', p.cost_price,
           'opening_stock_cost', p.opening_stock_cost,
           'stock_qty', p.stock_qty,
           'stock_value', round(p.stock_qty * p.cost_price, 2)
         ) order by p.name), '[]'::jsonb)
  into v_out
  from public.products p
  where p.business_id = p_business_id;

  return v_out;
end;
$$;

grant execute on function public.product_costs(uuid) to authenticated;

-- supabase/migrations/0009_accurate_reports.sql
-- ============================================================================
-- BizLedger · 0009 accurate reports
--   * profit_and_loss failed when a period had activity on more than one day
--   * dashboard_summary compared cash received with money still owed
--   * cash_flow left running costs out of cash going out
--   * credit still outstanding ignored tax the customer also owes
-- Same signatures as 0006, so the app needs no change to call them.
-- ============================================================================

create or replace function public.dashboard_summary(
  p_business_id uuid,
  p_from timestamptz,
  p_to   timestamptz
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
  v_is_manager boolean;
  v_span interval;
  v_prev_from timestamptz;
  v_prev_to timestamptz;
  v_prev_sales numeric(16,2);
  v_prev_expenses numeric(16,2);
  v_prev_cash numeric(16,2);
  v_prev_gross numeric(16,2);
  v_out jsonb;
begin
  select public.business_role(p_business_id) into v_role;
  if v_role is null and not public.is_super_admin() then
    raise exception 'forbidden: not a member of this business' using errcode = '42501';
  end if;
  v_is_manager := public.has_min_role(p_business_id, 'manager');

  v_span := greatest(coalesce(p_to, now()) - coalesce(p_from, now()), interval '1 second');
  v_prev_to := coalesce(p_from, now());
  v_prev_from := v_prev_to - v_span;

  select
    coalesce(sum(s.total - s.tax_amount), 0),
    coalesce(sum(s.cost_total), 0)
  into v_prev_sales, v_prev_gross
  from public.sales s
  where s.business_id = p_business_id and s.status = 'completed'
    and s.sold_at >= v_prev_from and s.sold_at < v_prev_to;

  v_prev_gross := v_prev_sales - v_prev_gross;

  select coalesce(sum(p.amount), 0) into v_prev_cash
  from public.payments p
  where p.business_id = p_business_id and p.direction = 'in' and p.voided_at is null
    and p.paid_at >= v_prev_from and p.paid_at < v_prev_to;

  select coalesce(sum(e.amount), 0) into v_prev_expenses
  from public.expenses e
  where e.business_id = p_business_id and e.status = 'recorded'
    and e.spent_at >= v_prev_from and e.spent_at < v_prev_to;

  select jsonb_build_object(
    'business_id', p_business_id,
    'from', p_from,
    'to', p_to,
    'currency', b.currency,
    'currency_symbol', b.currency_symbol,
    'role', v_role,

    -- current period
    'sales_total', cur.sales_total,
    'cost_of_goods', case when v_is_manager then cur.cost_total else null end,
    'gross_profit', case when v_is_manager then cur.sales_total - cur.cost_total else null end,
    'expenses_total', case when v_is_manager then cur.expenses_total else null end,
    'net_profit', case when v_is_manager then cur.sales_total - cur.cost_total - cur.expenses_total else null end,
    'cash_received', cur.cash_received,
    'credit_sales_outstanding', cur.credit_outstanding,
    'sales_count', cur.sales_count,
    'avg_sale', case when cur.sales_count > 0 then round(cur.sales_total / cur.sales_count, 2) else 0 end,

    -- money owed
    'owed_to_me', cur.owed_to_me,
    'owed_to_me_overdue', cur.owed_to_me_overdue,
    'i_owe', cur.i_owe,
    'i_owe_overdue', cur.i_owe_overdue,
    'low_stock_count', cur.low_stock_count,

    -- previous period (for the comparison strip)
    'previous', jsonb_build_object(
      'sales_total', v_prev_sales,
      'gross_profit', case when v_is_manager then v_prev_gross else null end,
      'expenses_total', case when v_is_manager then v_prev_expenses else null end,
      'net_profit', case when v_is_manager then v_prev_gross - v_prev_expenses else null end,
      'cash_received', v_prev_cash
    ),
    'previous_from', v_prev_from,
    'previous_to', v_prev_to
  )
  into v_out
  from public.businesses b,
  lateral (
    select
      coalesce((select sum(s.total - s.tax_amount) from public.sales s
                 where s.business_id = b.id and s.status = 'completed'
                   and s.sold_at >= p_from and s.sold_at < p_to), 0) as sales_total,
      coalesce((select sum(s.cost_total) from public.sales s
                 where s.business_id = b.id and s.status = 'completed'
                   and s.sold_at >= p_from and s.sold_at < p_to), 0) as cost_total,
      coalesce((select sum(e.amount) from public.expenses e
                 where e.business_id = b.id and e.status = 'recorded'
                   and e.spent_at >= p_from and e.spent_at < p_to), 0) as expenses_total,
      coalesce((select sum(p.amount) from public.payments p
                 where p.business_id = b.id and p.direction = 'in' and p.voided_at is null
                   and p.paid_at >= p_from and p.paid_at < p_to), 0) as cash_received,
      coalesce((select sum(s.total - s.amount_paid) from public.sales s
                 where s.business_id = b.id and s.status = 'completed' and s.total > s.amount_paid
                   and s.sold_at >= p_from and s.sold_at < p_to), 0) as credit_outstanding,
      coalesce((select count(*) from public.sales s
                 where s.business_id = b.id and s.status = 'completed'
                   and s.sold_at >= p_from and s.sold_at < p_to), 0) as sales_count,
      coalesce((select sum(d.original_amount - d.amount_paid) from public.debts d
                 where d.business_id = b.id and d.direction = 'receivable'
                   and d.status <> 'settled' and d.voided_at is null), 0) as owed_to_me,
      coalesce((select sum(d.original_amount - d.amount_paid) from public.debts d
                 where d.business_id = b.id and d.direction = 'receivable'
                   and d.status <> 'settled' and d.voided_at is null
                   and d.due_date is not null and d.due_date < now()), 0) as owed_to_me_overdue,
      coalesce((select sum(d.original_amount - d.amount_paid) from public.debts d
                 where d.business_id = b.id and d.direction = 'payable'
                   and d.status <> 'settled' and d.voided_at is null), 0) as i_owe,
      coalesce((select sum(d.original_amount - d.amount_paid) from public.debts d
                 where d.business_id = b.id and d.direction = 'payable'
                   and d.status <> 'settled' and d.voided_at is null
                   and d.due_date is not null and d.due_date < now()), 0) as i_owe_overdue,
      coalesce((select count(*) from public.products p
                 where p.business_id = b.id and p.is_active and p.track_stock
                   and p.stock_qty <= p.low_stock_threshold), 0) as low_stock_count
  ) cur
  where b.id = p_business_id;

  return v_out;
end;
$$;

create or replace function public.profit_and_loss(
  p_business_id uuid,
  p_from timestamptz,
  p_to   timestamptz
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_out jsonb;
begin
  perform public.require_role(p_business_id, 'manager');

  select jsonb_build_object(
    'revenue', coalesce(sum(s.total - s.tax_amount), 0),
    'tax_collected', coalesce(sum(s.tax_amount), 0),
    'cogs', coalesce(sum(s.cost_total), 0),
    'gross_profit', coalesce(sum(s.total - s.tax_amount), 0) - coalesce(sum(s.cost_total), 0),
    'sales_count', count(*),
    'voided_count', coalesce((select count(*) from public.sales v
                               where v.business_id = p_business_id and v.status = 'void'
                                 and v.sold_at >= p_from and v.sold_at < p_to), 0),
    'expenses', coalesce((select sum(e.amount) from public.expenses e
                           where e.business_id = p_business_id and e.status = 'recorded'
                             and e.spent_at >= p_from and e.spent_at < p_to), 0),
    'expense_breakdown', coalesce((
      select jsonb_agg(jsonb_build_object(
               'category', coalesce(e.category_name, 'Uncategorised'),
               'amount', e.total, 'count', e.cnt) order by e.total desc)
      from (
        select coalesce(e.category_name, 'Uncategorised') as category_name,
               sum(e.amount) as total, count(*) as cnt
        from public.expenses e
        where e.business_id = p_business_id and e.status = 'recorded'
          and e.spent_at >= p_from and e.spent_at < p_to
        group by 1
      ) e
    ), '[]'::jsonb),
    'by_day', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', to_char(d.day, 'YYYY-MM-DD'),
               'revenue', d.revenue, 'cogs', d.cogs, 'expenses', d.expenses,
               'net', d.revenue - d.cogs - d.expenses) order by d.day)
      from (
        select u.day, sum(u.revenue) as revenue, sum(u.cogs) as cogs, sum(u.expenses) as expenses
        from (
        select date_trunc('day', s.sold_at at time zone 'Africa/Lagos') as day,
               sum(s.total - s.tax_amount) as revenue,
               sum(s.cost_total) as cogs,
               0::numeric as expenses
        from public.sales s
        where s.business_id = p_business_id and s.status = 'completed'
          and s.sold_at >= p_from and s.sold_at < p_to
        group by 1
        union all
        select date_trunc('day', e.spent_at at time zone 'Africa/Lagos'), 0, 0, sum(e.amount)
        from public.expenses e
        where e.business_id = p_business_id and e.status = 'recorded'
          and e.spent_at >= p_from and e.spent_at < p_to
        group by 1
        ) u
        group by u.day
      ) d
    ), '[]'::jsonb)
  )
  into v_out
  from public.sales s
  where s.business_id = p_business_id and s.status = 'completed'
    and s.sold_at >= p_from and s.sold_at < p_to;

  v_out := v_out || jsonb_build_object(
    'net_profit', (v_out->>'gross_profit')::numeric - (v_out->>'expenses')::numeric,
    'from', p_from, 'to', p_to
  );

  return v_out;
end;
$$;

create or replace function public.cash_flow(
  p_business_id uuid,
  p_from timestamptz,
  p_to   timestamptz
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_out jsonb;
  v_exp numeric(16,2);
begin
  perform public.require_role(p_business_id, 'manager');

  select coalesce(sum(e.amount), 0) into v_exp
  from public.expenses e
  where e.business_id = p_business_id and e.status = 'recorded'
    and e.spent_at >= p_from and e.spent_at < p_to;

  select jsonb_build_object(
    'cash_in', coalesce(sum(case when p.direction = 'in' then p.amount else 0 end), 0),
    'cash_out', coalesce(sum(case when p.direction = 'out' then p.amount else 0 end), 0) + v_exp,
    'net_cash', coalesce(sum(case when p.direction = 'in' then p.amount else -p.amount end), 0) - v_exp,
    'on_expenses', v_exp,
    'from_sales', coalesce((select sum(p.amount) from public.payments p
                             where p.business_id = p_business_id and p.direction = 'in'
                               and p.payment_kind in ('sale','part_payment') and p.voided_at is null
                               and p.paid_at >= p_from and p.paid_at < p_to), 0),
    'from_debt_repayments', coalesce((select sum(p.amount) from public.payments p
                             where p.business_id = p_business_id and p.direction = 'in'
                               and p.payment_kind = 'debt_repayment' and p.voided_at is null
                               and p.paid_at >= p_from and p.paid_at < p_to), 0),
    'on_stock', coalesce((select sum(p.amount) from public.payments p
                             where p.business_id = p_business_id and p.direction = 'out'
                               and p.payment_kind = 'purchase' and p.voided_at is null
                               and p.paid_at >= p_from and p.paid_at < p_to), 0),
    'to_suppliers', coalesce((select sum(p.amount) from public.payments p
                             where p.business_id = p_business_id and p.direction = 'out'
                               and p.payment_kind = 'debt_repayment' and p.voided_at is null
                               and p.paid_at >= p_from and p.paid_at < p_to), 0),
    'by_day', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', to_char(d.day, 'YYYY-MM-DD'),
               'in', d.cin, 'out', d.cout,
               'net', d.cin - d.cout) order by d.day)
      from (
        select u.day, sum(u.cin) as cin, sum(u.cout) as cout
        from (
        select date_trunc('day', p.paid_at at time zone 'Africa/Lagos') as day,
               sum(case when p.direction = 'in' then p.amount else 0 end) as cin,
               sum(case when p.direction = 'out' then p.amount else 0 end) as cout
        from public.payments p
        where p.business_id = p_business_id and p.voided_at is null
          and p.paid_at >= p_from and p.paid_at < p_to
        group by 1
        union all
        select date_trunc('day', e.spent_at at time zone 'Africa/Lagos'), 0, sum(e.amount)
        from public.expenses e
        where e.business_id = p_business_id and e.status = 'recorded'
          and e.spent_at >= p_from and e.spent_at < p_to
        group by 1
        ) u
        group by u.day
      ) d
    ), '[]'::jsonb),
    'from', p_from, 'to', p_to
  )
  into v_out
  from public.payments p
  where p.business_id = p_business_id and p.voided_at is null
    and p.paid_at >= p_from and p.paid_at < p_to;

  return v_out;
end;
$$;

-- supabase/migrations/0010_payroll_assistant_connect.sql
-- ============================================================================
-- BizLedger · 0010 payroll, task bot, connections
--   * salaries are owner-only, enforced here and not just in the interface
--   * the bot proposes, a person approves, and both steps are kept
--   * outside systems write through one function that checks a hashed key and
--     can be retried without recording anything twice
-- ============================================================================

-- ---------------------------------------------------------------------------
-- people and payroll
-- ---------------------------------------------------------------------------
create table if not exists public.employees (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name        text not null check (char_length(trim(name)) between 1 and 120),
  job_title   text,
  phone       text,
  salary      numeric(16,2) not null check (salary >= 0),
  is_active   boolean not null default true,
  created_by  uuid references public.profiles(id) default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists employees_business_idx on public.employees(business_id, is_active);

create table if not exists public.payroll_runs (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  period      date not null,
  status      text not null default 'draft' check (status in ('draft','paid')),
  total_paid  numeric(16,2),
  method_name text,
  paid_at     timestamptz,
  expense_id  uuid references public.expenses(id) on delete set null,
  created_by  uuid references public.profiles(id),
  created_at  timestamptz not null default now(),
  unique (business_id, period)
);

create table if not exists public.payroll_items (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  run_id      uuid not null references public.payroll_runs(id) on delete cascade,
  employee_id uuid references public.employees(id) on delete set null,
  name        text not null,
  job_title   text,
  base        numeric(16,2) not null default 0,
  bonus       numeric(16,2) not null default 0 check (bonus >= 0),
  deduction   numeric(16,2) not null default 0 check (deduction >= 0),
  note        text,
  net         numeric(16,2) generated always as (base + bonus - deduction) stored,
  check (base + bonus - deduction >= 0),
  unique (run_id, employee_id)
);

drop trigger if exists employees_touch on public.employees;
create trigger employees_touch before update on public.employees
  for each row execute function public.touch_updated_at();

alter table public.employees     enable row level security;
alter table public.payroll_runs  enable row level security;
alter table public.payroll_items enable row level security;

drop policy if exists employees_owner_select on public.employees;
create policy employees_owner_select on public.employees for select
  using (public.has_min_role(business_id, 'owner'));
drop policy if exists employees_owner_insert on public.employees;
create policy employees_owner_insert on public.employees for insert
  with check (public.has_min_role(business_id, 'owner') and public.business_can_write(business_id));
drop policy if exists employees_owner_update on public.employees;
create policy employees_owner_update on public.employees for update
  using (public.has_min_role(business_id, 'owner') and public.business_can_write(business_id))
  with check (public.has_min_role(business_id, 'owner') and public.business_can_write(business_id));

-- runs and items are written only by the functions below
drop policy if exists payroll_runs_select on public.payroll_runs;
create policy payroll_runs_select on public.payroll_runs for select
  using (public.has_min_role(business_id, 'owner'));
drop policy if exists payroll_items_select on public.payroll_items;
create policy payroll_items_select on public.payroll_items for select
  using (public.has_min_role(business_id, 'owner'));

create or replace function public.require_writer(p_business_id uuid, p_min text)
returns void
language plpgsql stable security definer set search_path = public
as $$
begin
  perform public.require_role(p_business_id, p_min);
  if not public.business_can_write(p_business_id) then
    raise exception 'this account is suspended' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.prepare_payroll(p_business_id uuid, p_period date)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_run public.payroll_runs%rowtype;
  v_period date := date_trunc('month', p_period)::date;
begin
  perform public.require_writer(p_business_id, 'owner');
  if not exists (select 1 from public.employees where business_id = p_business_id and is_active) then
    raise exception 'add at least one staff member before preparing payroll';
  end if;

  insert into public.payroll_runs (business_id, period, created_by)
  values (p_business_id, v_period, auth.uid())
  on conflict (business_id, period) do nothing;

  select * into v_run from public.payroll_runs
   where business_id = p_business_id and period = v_period for update;

  if v_run.status = 'draft' then
    insert into public.payroll_items (business_id, run_id, employee_id, name, job_title, base)
    select p_business_id, v_run.id, e.id, e.name, e.job_title, e.salary
    from public.employees e
    where e.business_id = p_business_id and e.is_active
    on conflict (run_id, employee_id) do nothing;
  end if;

  return jsonb_build_object('run_id', v_run.id, 'status', v_run.status, 'period', v_period,
    'people', (select count(*) from public.payroll_items where run_id = v_run.id),
    'total', (select coalesce(sum(net), 0) from public.payroll_items where run_id = v_run.id));
end;
$$;

create or replace function public.update_payroll_item(
  p_business_id uuid, p_item_id uuid, p_bonus numeric, p_deduction numeric, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_item public.payroll_items%rowtype;
begin
  perform public.require_writer(p_business_id, 'owner');
  select i.* into v_item from public.payroll_items i
    join public.payroll_runs r on r.id = i.run_id
   where i.id = p_item_id and i.business_id = p_business_id and r.status = 'draft'
   for update of i, r;
  if not found then raise exception 'this payroll has already been paid, or the person is not on it'; end if;
  if coalesce(p_bonus, 0) < 0 or coalesce(p_deduction, 0) < 0 then
    raise exception 'bonus and deduction cannot be negative';
  end if;
  if v_item.base + coalesce(p_bonus, 0) - coalesce(p_deduction, 0) < 0 then
    raise exception 'deductions cannot be more than the pay';
  end if;
  update public.payroll_items
     set bonus = round(coalesce(p_bonus, 0), 2), deduction = round(coalesce(p_deduction, 0), 2),
         note = nullif(trim(coalesce(p_note, '')), '')
   where id = p_item_id returning * into v_item;
  return jsonb_build_object('id', v_item.id, 'net', v_item.net);
end;
$$;

-- Records that salaries were paid. It never moves money.
create or replace function public.mark_payroll_paid(
  p_business_id uuid, p_run_id uuid, p_method_name text default 'Transfer', p_paid_at timestamptz default now())
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_run public.payroll_runs%rowtype;
  v_total numeric(16,2);
  v_people int;
  v_cat uuid;
  v_exp jsonb;
begin
  perform public.require_writer(p_business_id, 'owner');
  select * into v_run from public.payroll_runs
   where id = p_run_id and business_id = p_business_id for update;
  if not found then raise exception 'payroll not found'; end if;
  if v_run.status = 'paid' then raise exception 'this payroll is already marked as paid'; end if;

  select coalesce(sum(net), 0), count(*) into v_total, v_people
  from public.payroll_items where run_id = p_run_id;
  if v_total <= 0 then raise exception 'there is nothing to pay on this payroll'; end if;

  select id into v_cat from public.categories
   where business_id = p_business_id and kind = 'expense' and lower(name) in ('salaries','salary','wages','salaries & wages')
   order by sort_order limit 1;
  if v_cat is null then
    insert into public.categories (business_id, name, kind) values (p_business_id, 'Salaries', 'expense')
    returning id into v_cat;
  end if;

  v_exp := public.record_expense(
    p_business_id => p_business_id, p_amount => v_total, p_category_id => v_cat,
    p_description => 'Payroll ' || to_char(v_run.period, 'FMMonth YYYY') || ' (' || v_people || case when v_people = 1 then ' person)' else ' people)' end,
    p_spent_at => p_paid_at, p_paid_by => p_method_name);

  update public.payroll_runs
     set status = 'paid', total_paid = v_total, method_name = p_method_name,
         paid_at = p_paid_at, expense_id = (v_exp->>'id')::uuid
   where id = p_run_id;

  insert into public.audit_logs (business_id, table_name, record_id, action, changes, actor_id)
  values (p_business_id, 'payroll_runs', p_run_id::text, 'update',
          jsonb_build_object('paid', v_total, 'people', v_people), auth.uid());

  return jsonb_build_object('run_id', p_run_id, 'total', v_total, 'people', v_people, 'expense_id', v_exp->>'id');
end;
$$;

-- Voiding the salary expense reopens the payroll, so the two never disagree.
create or replace function public.reopen_payroll_on_void()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.status = 'void' and old.status <> 'void' then
    update public.payroll_runs
       set status = 'draft', total_paid = null, paid_at = null, expense_id = null
     where expense_id = new.id;
  end if;
  return new;
end;
$$;
drop trigger if exists expenses_reopen_payroll on public.expenses;
create trigger expenses_reopen_payroll after update of status on public.expenses
  for each row execute function public.reopen_payroll_on_void();

-- ---------------------------------------------------------------------------
-- recurring expenses: post the next one, exactly once
-- ---------------------------------------------------------------------------
create or replace function public.post_recurring_expense(p_business_id uuid, p_expense_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_e public.expenses%rowtype;
begin
  perform public.require_writer(p_business_id, 'manager');
  select * into v_e from public.expenses
   where id = p_expense_id and business_id = p_business_id and status = 'recorded' for update;
  if not found or v_e.next_due_at is null then
    raise exception 'that repeating expense has already been recorded';
  end if;
  update public.expenses set next_due_at = null where id = v_e.id;
  return public.record_expense(
    p_business_id => p_business_id, p_amount => v_e.amount, p_category_id => v_e.category_id,
    p_description => v_e.description, p_spent_at => v_e.next_due_at,
    p_recurrence => v_e.recurrence, p_paid_by => v_e.paid_by);
end;
$$;

-- ---------------------------------------------------------------------------
-- the task bot
-- ---------------------------------------------------------------------------
create table if not exists public.assistants (
  business_id  uuid not null references public.businesses(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  name         text not null check (char_length(trim(name)) between 1 and 24),
  tour_done_at timestamptz,
  created_at   timestamptz not null default now(),
  primary key (business_id, user_id)
);

create table if not exists public.bot_tasks (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  tool        text not null,
  args        jsonb not null default '{}'::jsonb,
  title       text not null,
  details     jsonb not null default '[]'::jsonb,
  status      text not null default 'proposed'
                check (status in ('proposed','running','done','declined','failed')),
  result      text,
  created_at  timestamptz not null default now(),
  decided_at  timestamptz
);
create index if not exists bot_tasks_business_idx on public.bot_tasks(business_id, user_id, created_at desc);

create table if not exists public.reminders (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  title       text not null check (char_length(title) between 1 and 200),
  due_at      timestamptz not null,
  done_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists reminders_user_idx on public.reminders(business_id, user_id, due_at) where done_at is null;

do $$
declare t text;
begin
  foreach t in array array['assistants','bot_tasks','reminders'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I_own_select on public.%I', t, t);
    execute format('create policy %I_own_select on public.%I for select using (user_id = auth.uid() and public.is_business_member(business_id))', t, t);
    execute format('drop policy if exists %I_own_insert on public.%I', t, t);
    execute format('create policy %I_own_insert on public.%I for insert with check (user_id = auth.uid() and public.is_business_member(business_id))', t, t);
    execute format('drop policy if exists %I_own_update on public.%I', t, t);
    execute format('create policy %I_own_update on public.%I for update using (user_id = auth.uid() and public.is_business_member(business_id)) with check (user_id = auth.uid() and public.is_business_member(business_id))', t, t);
  end loop;
end $$;

-- How many AI replies each business has used today. Keeps one busy (or abusive)
-- account from running up the AI bill; past the limit the bot uses its built-in
-- commands, which cost nothing.
create table if not exists public.bot_usage (
  business_id uuid not null references public.businesses(id) on delete cascade,
  day         date not null default current_date,
  used        int not null default 0,
  primary key (business_id, day)
);
alter table public.bot_usage enable row level security;

create or replace function public.take_bot_turn(p_business_id uuid, p_limit int)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare v_used int;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.bot_usage (business_id, used) values (p_business_id, 1)
  on conflict (business_id, day) do update set used = public.bot_usage.used + 1
  returning used into v_used;
  return v_used <= p_limit;
end;
$$;

-- ---------------------------------------------------------------------------
-- connections: API keys, and a record of everything that arrived
-- ---------------------------------------------------------------------------
create table if not exists public.api_keys (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses(id) on delete cascade,
  name         text not null check (char_length(trim(name)) between 1 and 60),
  prefix       text not null,
  key_hash     text not null unique,
  created_by   uuid not null references public.profiles(id) default auth.uid(),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);
create table if not exists public.integration_events (
  id          bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  api_key_id  uuid references public.api_keys(id) on delete set null,
  kind        text not null,
  external_id text not null,
  result      jsonb,
  created_at  timestamptz not null default now(),
  unique (business_id, kind, external_id)
);

alter table public.api_keys           enable row level security;
alter table public.integration_events enable row level security;
drop policy if exists api_keys_owner_select on public.api_keys;
create policy api_keys_owner_select on public.api_keys for select
  using (public.has_min_role(business_id, 'owner'));
drop policy if exists api_keys_owner_insert on public.api_keys;
create policy api_keys_owner_insert on public.api_keys for insert
  with check (public.has_min_role(business_id, 'owner') and created_by = auth.uid());
drop policy if exists api_keys_owner_update on public.api_keys;
create policy api_keys_owner_update on public.api_keys for update
  using (public.has_min_role(business_id, 'owner'))
  with check (public.has_min_role(business_id, 'owner') and created_by = auth.uid());
drop policy if exists integration_events_select on public.integration_events;
create policy integration_events_select on public.integration_events for select
  using (public.has_min_role(business_id, 'manager'));

-- Called without a signed-in user. The hashed key is the credential, and the
-- work runs with the rights of the person who created that key, so the normal
-- role checks inside record_sale / record_expense still apply.
create or replace function public.api_ingest(
  p_key_hash text, p_kind text, p_external_id text, p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_key public.api_keys%rowtype;
  v_event bigint;
  v_out jsonb;
  v_items jsonb := '[]'::jsonb;
  v_item jsonb;
  v_pid uuid;
  v_pname text;
  v_price numeric(16,2);
  v_total numeric(16,2) := 0;
  v_tax numeric(6,3);
  v_paid numeric(16,2);
  v_cat uuid;
begin
  select * into v_key from public.api_keys where key_hash = p_key_hash and revoked_at is null;
  if not found then raise exception 'invalid api key' using errcode = '28000'; end if;
  if coalesce(trim(p_external_id), '') = '' then raise exception 'external_id is required'; end if;

  insert into public.integration_events (business_id, api_key_id, kind, external_id)
  values (v_key.business_id, v_key.id, p_kind, left(p_external_id, 200))
  on conflict (business_id, kind, external_id) do nothing
  returning id into v_event;
  if v_event is null then
    select result into v_out from public.integration_events
     where business_id = v_key.business_id and kind = p_kind and external_id = left(p_external_id, 200);
    return coalesce(v_out, '{}'::jsonb) || '{"duplicate": true}'::jsonb;
  end if;

  perform set_config('request.jwt.claim.sub', v_key.created_by::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_key.created_by, 'role', 'authenticated')::text, true);

  if p_kind = 'sale' then
    for v_item in select * from jsonb_array_elements(coalesce(p_payload->'items', '[]'::jsonb)) loop
      v_pid := null; v_pname := v_item->>'name'; v_price := (v_item->>'unit_price')::numeric;
      if coalesce(v_item->>'sku', '') <> '' then
        select id, name, coalesce(v_price, selling_price) into v_pid, v_pname, v_price from public.products
         where business_id = v_key.business_id and lower(sku) = lower(v_item->>'sku') and is_active limit 1;
        if v_pid is null then raise exception 'no product has the sku %', v_item->>'sku'; end if;
      elsif coalesce(v_pname, '') = '' then
        raise exception 'each item needs a sku or a name';
      end if;
      if v_price is null then raise exception 'items without a sku need a unit_price'; end if;
      if v_price < 0 then raise exception 'unit_price cannot be negative'; end if;
      v_items := v_items || jsonb_build_object('product_id', v_pid, 'name', left(v_pname, 160),
        'qty', coalesce((v_item->>'qty')::numeric, 1), 'unit_price', v_price);
      v_total := v_total + round(coalesce((v_item->>'qty')::numeric, 1) * v_price, 2);
    end loop;
    select tax_rate into v_tax from public.businesses where id = v_key.business_id;
    v_total := round(v_total * (1 + coalesce(v_tax, 0) / 100.0), 2);
    v_paid := least(coalesce((p_payload->>'paid')::numeric, v_total), v_total);
    v_out := public.record_sale(
      p_business_id => v_key.business_id, p_items => v_items,
      p_customer_name => nullif(left(p_payload->>'customer_name', 160), ''),
      p_sold_at => coalesce((p_payload->>'sold_at')::timestamptz, now()),
      p_notes => 'From ' || v_key.name,
      p_payments => case when v_paid > 0 then jsonb_build_array(jsonb_build_object(
        'amount', v_paid, 'method_name', coalesce(p_payload->>'method', 'Online'), 'method_kind', 'other',
        'paid_at', coalesce((p_payload->>'sold_at')::timestamptz, now()))) else '[]'::jsonb end);
    v_out := v_out - 'cost_total' - 'gross_profit';
  elsif p_kind = 'expense' then
    select id into v_cat from public.categories
     where business_id = v_key.business_id and kind = 'expense' and lower(name) = lower(p_payload->>'category') limit 1;
    v_out := public.record_expense(
      p_business_id => v_key.business_id, p_amount => round((p_payload->>'amount')::numeric, 2), p_category_id => v_cat,
      p_description => left(coalesce(p_payload->>'description', 'From ' || v_key.name), 300),
      p_spent_at => coalesce((p_payload->>'spent_at')::timestamptz, now()));
  else
    raise exception 'unknown record type';
  end if;

  update public.integration_events set result = v_out where id = v_event;
  update public.api_keys set last_used_at = now() where id = v_key.id;
  return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- spreadsheet import: every row is saved, or none are. Uploading the same file
-- twice skips the rows that are already there.
-- ---------------------------------------------------------------------------
create or replace function public.import_records(p_business_id uuid, p_kind text, p_rows jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  r record;
  v_row jsonb;
  v_new bigint;
  v_done int := 0;
  v_skipped int := 0;
  v_id uuid;
  v_amount numeric(16,2);
  v_date timestamptz;
  v_qty numeric(16,3);
begin
  perform public.require_writer(p_business_id, case when p_kind = 'employees' then 'owner' else 'manager' end);
  if p_kind not in ('products','customers','expenses','sales','debts','employees') then
    raise exception 'unknown import type';
  end if;
  if jsonb_array_length(coalesce(p_rows, '[]'::jsonb)) > 1000 then
    raise exception 'import up to 1,000 rows at a time';
  end if;

  for r in
    select e.value as row, e.ordinality as n,
           row_number() over (partition by e.value order by e.ordinality) as copy
    from jsonb_array_elements(p_rows) with ordinality e order by e.ordinality
  loop
    v_row := r.row;
    begin
      if p_kind in ('products','customers','employees') then
        -- these are matched by name
        v_new := 1;
      else
        -- identical lines in one file are real repeats; the same file again is not
        v_new := null;
        insert into public.integration_events (business_id, kind, external_id)
        values (p_business_id, 'import_' || p_kind, md5(v_row::text || ':' || r.copy))
        on conflict (business_id, kind, external_id) do nothing returning id into v_new;
        v_amount := round((v_row->>'amount')::numeric, 2);
        v_date := coalesce((v_row->>'date')::timestamptz, now());
      end if;
      if v_new is null then v_skipped := v_skipped + 1; continue; end if;

      if p_kind = 'products' then
        if exists (select 1 from public.products where business_id = p_business_id and lower(name) = lower(trim(v_row->>'name'))) then
          v_skipped := v_skipped + 1; continue;
        end if;
        v_qty := coalesce((v_row->>'stock')::numeric, 0);
        insert into public.products (business_id, name, sku, selling_price, cost_price, stock_qty,
                                     low_stock_threshold, opening_stock_cost, created_by)
        values (p_business_id, trim(v_row->>'name'), nullif(v_row->>'sku', ''),
                coalesce((v_row->>'price')::numeric, 0), coalesce((v_row->>'cost')::numeric, 0), v_qty,
                coalesce((v_row->>'low_stock')::numeric, 0),
                round(v_qty * coalesce((v_row->>'cost')::numeric, 0), 2), auth.uid())
        returning id into v_id;
        if v_qty > 0 then
          insert into public.inventory_movements (business_id, product_id, kind, qty_delta, unit_cost, note, created_by)
          values (p_business_id, v_id, 'import', v_qty, coalesce((v_row->>'cost')::numeric, 0), 'Imported', auth.uid());
        end if;
      elsif p_kind = 'customers' then
        if exists (select 1 from public.customers where business_id = p_business_id and lower(name) = lower(trim(v_row->>'name'))) then
          v_skipped := v_skipped + 1; continue;
        end if;
        insert into public.customers (business_id, name, phone, email, created_by)
        values (p_business_id, trim(v_row->>'name'), nullif(v_row->>'phone', ''), nullif(v_row->>'email', ''), auth.uid());
      elsif p_kind = 'employees' then
        if exists (select 1 from public.employees where business_id = p_business_id and is_active and lower(name) = lower(trim(v_row->>'name'))) then
          v_skipped := v_skipped + 1; continue;
        end if;
        insert into public.employees (business_id, name, job_title, phone, salary)
        values (p_business_id, trim(v_row->>'name'), nullif(v_row->>'job_title', ''), nullif(v_row->>'phone', ''), (v_row->>'salary')::numeric);
      elsif p_kind = 'expenses' then
        select id into v_id from public.categories
         where business_id = p_business_id and kind = 'expense' and lower(name) = lower(trim(v_row->>'category')) limit 1;
        perform public.record_expense(p_business_id => p_business_id, p_amount => v_amount, p_category_id => v_id,
          p_description => left(coalesce(nullif(v_row->>'description', ''), 'Imported expense'), 300), p_spent_at => v_date);
      elsif p_kind = 'sales' then
        perform public.record_sale(p_business_id => p_business_id,
          p_items => jsonb_build_array(jsonb_build_object('name', left(coalesce(nullif(v_row->>'description', ''), 'Imported sale'), 160), 'qty', 1, 'unit_price', v_amount)),
          p_customer_name => nullif(left(v_row->>'customer', 160), ''), p_sold_at => v_date, p_notes => 'Imported',
          p_payments => jsonb_build_array(jsonb_build_object('amount',
            round(v_amount * (1 + (select tax_rate from public.businesses where id = p_business_id) / 100.0), 2),
            'method_name', 'Imported', 'method_kind', 'other', 'paid_at', v_date)));
      elsif p_kind = 'debts' then
        perform public.create_debt(p_business_id => p_business_id, p_direction => 'receivable',
          p_party_name => v_row->>'name', p_amount => v_amount,
          p_due_date => (v_row->>'due')::timestamptz, p_party_phone => nullif(v_row->>'phone', ''), p_notes => 'Imported');
      end if;
      v_done := v_done + 1;
    exception when others then
      raise exception 'Row %: %', r.n, sqlerrm;
    end;
  end loop;

  insert into public.audit_logs (business_id, table_name, record_id, action, changes, actor_id)
  values (p_business_id, p_kind, null, 'insert', jsonb_build_object('imported', v_done, 'skipped', v_skipped), auth.uid());
  return jsonb_build_object('imported', v_done, 'skipped', v_skipped);
end;
$$;

-- ---------------------------------------------------------------------------
-- team: add someone by the email they signed up with
-- ---------------------------------------------------------------------------
create or replace function public.add_member_by_email(p_business_id uuid, p_email text, p_role text)
returns text
language plpgsql security definer set search_path = public
as $$
declare v_user uuid; v_name text;
begin
  if not public.has_min_role(p_business_id, 'owner') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_role not in ('manager', 'sales') then raise exception 'choose Manager or Sales staff'; end if;
  select id, coalesce(full_name, email) into v_user, v_name from public.profiles
   where lower(email) = lower(trim(p_email)) limit 1;
  if v_user is null then
    raise exception 'no BizLedger account uses that email yet. Ask them to sign up first, then add them here';
  end if;
  if exists (select 1 from public.business_members where business_id = p_business_id and user_id = v_user) then
    raise exception 'that person is already on your team';
  end if;
  insert into public.business_members (business_id, user_id, role, invited_by)
  values (p_business_id, v_user, p_role, auth.uid());
  return v_name;
end;
$$;
revoke all on function public.add_member_by_email(uuid, text, text) from public, anon;
grant execute on function public.add_member_by_email(uuid, text, text) to authenticated;

-- supabase/migrations/0011_fix_sample_data.sql
-- "Start with sample data" always failed: two customers were inserted but only
-- one id can be returned into a variable. Same function, one insert each, and
-- each payment is dated with its sale instead of piling up as cash today.
create or replace function public.seed_sample_data(p_business_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prod uuid;
  v_sale jsonb;
  v_i int;
  v_cust uuid;
begin
  if not public.has_min_role(p_business_id, 'manager') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  insert into public.customers (business_id, name, phone, created_by)
  values (p_business_id, 'Tunde Bello', '+2348098765432', auth.uid());
  insert into public.customers (business_id, name, phone, created_by)
  values (p_business_id, 'Adaeze Obi', '+2348012345678', auth.uid())
  returning id into v_cust;

  for v_i in 1..12 loop
    select id into v_prod from public.products
     where business_id = p_business_id and track_stock and is_active
     order by random() limit 1;

    if v_prod is not null then
      v_sale := public.record_sale(
        p_business_id,
        jsonb_build_array(jsonb_build_object(
          'product_id', v_prod,
          'name', (select name from public.products where id = v_prod),
          'qty', 1 + (v_i % 3),
          'unit_price', (select selling_price from public.products where id = v_prod),
          'unit_discount', 0
        )),
        case when v_i % 3 = 0 then v_cust else null end,
        case when v_i % 3 = 0 then 'Adaeze Obi' else null end,
        0,
        now() - (v_i || ' days')::interval,
        null,
        case when v_i % 3 = 0 then
          jsonb_build_array(jsonb_build_object('amount', 0, 'method_name', 'Credit', 'method_kind', 'credit'))
        else
          jsonb_build_array(jsonb_build_object(
            'amount', (select (selling_price * (1 + (v_i % 3))) from public.products where id = v_prod),
            'method_name', case when v_i % 2 = 0 then 'Bank transfer' else 'Cash' end,
            'method_kind', case when v_i % 2 = 0 then 'transfer' else 'cash' end,
            'paid_at', now() - (v_i || ' days')::interval))
        end
      );
    end if;
  end loop;

  perform public.record_expense(p_business_id, 15000, null, 'Transport', now() - interval '2 days');
  perform public.record_expense(p_business_id, 45000, null, 'Shop rent', now() - interval '6 days');
  perform public.record_expense(p_business_id, 8000, null, 'Airtime and data', now() - interval '1 day', 'monthly');

  return jsonb_build_object('business_id', p_business_id, 'status', 'seeded');
end;
$$;

-- supabase/migrations/0012_fix_supplier_payments.sql
-- Paying a supplier for stock bought on credit always failed: the payment was
-- linked to the purchase as if it were a sale. Same function, right link.
create or replace function public.pay_debt(
  p_business_id uuid,
  p_debt_id     uuid,
  p_amount      numeric,
  p_method_name text default 'Cash',
  p_method_kind text default 'cash',
  p_paid_at     timestamptz default now(),
  p_note        text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_debt public.debts%rowtype;
  v_direction text;
  v_remaining numeric(16,2);
  v_payment_id uuid;
  v_out jsonb;
begin
  if not public.has_min_role(p_business_id, 'sales') or not public.business_can_write(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'amount must be greater than zero'; end if;

  select * into v_debt from public.debts
   where id = p_debt_id and business_id = p_business_id and voided_at is null
   for update;
  if not found then raise exception 'debt not found'; end if;

  v_remaining := v_debt.original_amount - v_debt.amount_paid;
  if p_amount > v_remaining then
    raise exception 'payment (%) is more than the balance (%)', p_amount, v_remaining;
  end if;

  v_direction := case when v_debt.direction = 'receivable' then 'in' else 'out' end;

  insert into public.payments (
    business_id, direction, debt_id, sale_id, purchase_id, amount, paid_at,
    method_name, method_kind, note, payment_kind, created_by
  ) values (
    p_business_id, v_direction, v_debt.id,
    case when v_debt.source = 'sale' then v_debt.source_id end,
    case when v_debt.source = 'purchase' then v_debt.source_id end,
    p_amount, p_paid_at,
    p_method_name, p_method_kind, p_note, 'debt_repayment', auth.uid()
  )
  returning id into v_payment_id;

  insert into public.audit_logs (business_id, table_name, record_id, action, changes, actor_id)
  values (p_business_id, 'debts', v_debt.id::text, 'update',
          jsonb_build_object('payment', p_amount, 'direction', v_direction), auth.uid());

  select jsonb_build_object(
    'debt_id', id, 'amount_paid', amount_paid, 'original_amount', original_amount,
    'balance', original_amount - amount_paid, 'status', status
  ) into v_out from public.debts where id = v_debt.id;

  return v_out;
end;
$$;

-- supabase/migrations/0013_fix_void_sale.sql
-- Voiding a part-paid sale left the customer owing the rest, and left the money
-- in cash received. Both are now cancelled with the sale. Sales voided before
-- this runs are not changed.
create or replace function public.void_sale(
  p_business_id uuid,
  p_sale_id     uuid,
  p_reason      text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale public.sales%rowtype;
  v_item public.sale_items%rowtype;
begin
  if not public.has_min_role(p_business_id, 'manager') or not public.business_can_write(p_business_id) then
    raise exception 'forbidden: manager role required' using errcode = '42501';
  end if;

  select * into v_sale from public.sales
   where id = p_sale_id and business_id = p_business_id for update;
  if not found then raise exception 'sale not found'; end if;
  if v_sale.status = 'void' then return jsonb_build_object('sale_id', p_sale_id, 'status', 'void'); end if;

  for v_item in select * from public.sale_items where sale_id = p_sale_id loop
    if v_item.product_id is not null then
      update public.products set stock_qty = stock_qty + v_item.qty
       where id = v_item.product_id and business_id = p_business_id;
      insert into public.inventory_movements (
        business_id, product_id, kind, qty_delta, unit_cost,
        reference_type, reference_id, note, created_by
      ) values (
        p_business_id, v_item.product_id, 'void', v_item.qty, v_item.unit_cost,
        'sale', p_sale_id::text, coalesce(p_reason, 'Sale voided'), auth.uid()
      );
    end if;
  end loop;

  update public.sales
     set status = 'void', voided_at = now(), voided_by = auth.uid(), void_reason = p_reason
   where id = p_sale_id;

  -- Payments first: cancelling them recalculates the debt, which is then closed.
  update public.payments set voided_at = now()
   where sale_id = p_sale_id and business_id = p_business_id and voided_at is null;

  update public.debts set voided_at = now(), status = 'settled'
   where source = 'sale' and source_id = p_sale_id and business_id = p_business_id;

  insert into public.audit_logs (business_id, table_name, record_id, action, changes, actor_id)
  values (p_business_id, 'sales', p_sale_id::text, 'void',
          jsonb_build_object('reason', p_reason), auth.uid());

  return jsonb_build_object('sale_id', p_sale_id, 'status', 'void');
end;
$$;

do $$ declare t text; begin
  select string_agg(tablename, ', ') into t from pg_tables where schemaname='public' and not rowsecurity;
  if t is not null then raise exception 'row security missing on: %', t; end if;
end $$;
commit;
select count(*) as tables, count(*) filter (where rowsecurity) as protected_tables, (select count(*) from pg_policies where schemaname='public') as policies, (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where nspname='public') as functions from pg_tables where schemaname='public';

-- supabase/migrations/0014_connect_shops.sql
-- For shops that send their orders here, such as JOVAN: cancel a refunded order,
-- take an order discount, accept prices that already include tax, and match a
-- product by its name. Requests written for the earlier version work as before.
create or replace function public.api_ingest(
  p_key_hash text, p_kind text, p_external_id text, p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_key public.api_keys%rowtype;
  v_event bigint;
  v_out jsonb;
  v_items jsonb := '[]'::jsonb;
  v_item jsonb;
  v_pid uuid;
  v_pname text;
  v_price numeric(16,2);
  v_total numeric(16,2) := 0;
  v_tax numeric(6,3);
  v_paid numeric(16,2);
  v_cat uuid;
  v_qty numeric(16,3);
  v_gross numeric(16,2) := 0;
  v_discount numeric(16,2);
  v_revenue numeric(16,2);
  v_inclusive boolean := coalesce((p_payload->>'prices_include_tax')::boolean, false);
  v_match boolean := coalesce((p_payload->>'match_names')::boolean, false);
  v_ref uuid;
begin
  select * into v_key from public.api_keys where key_hash = p_key_hash and revoked_at is null;
  if not found then raise exception 'invalid api key' using errcode = '28000'; end if;
  if coalesce(trim(p_external_id), '') = '' then raise exception 'external_id is required'; end if;

  insert into public.integration_events (business_id, api_key_id, kind, external_id)
  values (v_key.business_id, v_key.id, p_kind, left(p_external_id, 200))
  on conflict (business_id, kind, external_id) do nothing
  returning id into v_event;
  if v_event is null then
    select result into v_out from public.integration_events
     where business_id = v_key.business_id and kind = p_kind and external_id = left(p_external_id, 200);
    return coalesce(v_out, '{}'::jsonb) || '{"duplicate": true}'::jsonb;
  end if;

  perform set_config('request.jwt.claim.sub', v_key.created_by::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_key.created_by, 'role', 'authenticated')::text, true);

  if p_kind = 'sale' then
    select coalesce(tax_rate, 0) into v_tax from public.businesses where id = v_key.business_id;
    for v_item in select * from jsonb_array_elements(coalesce(p_payload->'items', '[]'::jsonb)) loop
      v_pid := null; v_pname := v_item->>'name'; v_price := (v_item->>'unit_price')::numeric;
      v_qty := coalesce((v_item->>'qty')::numeric, 1);
      if coalesce(v_item->>'sku', '') <> '' then
        select id, name, coalesce(v_price, selling_price) into v_pid, v_pname, v_price from public.products
         where business_id = v_key.business_id and lower(sku) = lower(v_item->>'sku') and is_active limit 1;
        if v_pid is null then raise exception 'no product has the sku %', v_item->>'sku'; end if;
      elsif coalesce(v_pname, '') = '' then
        raise exception 'each item needs a sku or a name';
      elsif v_match then
        -- One clear match with enough stock, or none: a sale that already
        -- happened is never refused because the stock count here is behind.
        select (array_agg(p.id))[1] into v_pid from public.products p
         where p.business_id = v_key.business_id and p.is_active
           and lower(trim(p.name)) = lower(trim(v_pname))
        having count(*) = 1 and bool_and(not p.track_stock or p.stock_qty >= v_qty);
        if v_items @> jsonb_build_array(jsonb_build_object('product_id', v_pid)) then v_pid := null; end if;
      end if;
      if v_price is null then raise exception 'items without a sku need a unit_price'; end if;
      if v_price < 0 then raise exception 'unit_price cannot be negative'; end if;
      v_gross := v_gross + round(v_qty * v_price, 2);
      -- Rounded up, so the kobo left over comes off as discount below.
      if v_inclusive then v_price := ceil(v_price / (1 + v_tax / 100.0) * 100) / 100; end if;
      v_items := v_items || jsonb_build_object('product_id', v_pid, 'name', left(v_pname, 160),
        'qty', v_qty, 'unit_price', v_price);
      v_total := v_total + round(v_qty * v_price, 2);
    end loop;
    v_discount := round(coalesce((p_payload->>'discount')::numeric, 0), 2);
    if v_discount < 0 then raise exception 'discount cannot be negative'; end if;
    v_gross := v_gross - v_discount;
    if v_gross < 0 then raise exception 'discount cannot exceed the sale amount'; end if;
    v_revenue := case when v_inclusive then round(v_gross / (1 + v_tax / 100.0), 2) else v_gross end;
    v_discount := v_total - v_revenue;
    v_total := v_revenue + round(v_revenue * v_tax / 100.0, 2);
    v_paid := (p_payload->>'paid')::numeric;
    if v_paid is null or v_paid > v_total or (v_inclusive and v_paid >= v_gross) then v_paid := v_total; end if;
    v_out := public.record_sale(
      p_business_id => v_key.business_id, p_items => v_items,
      p_order_discount => v_discount,
      p_customer_name => nullif(left(p_payload->>'customer_name', 160), ''),
      p_sold_at => coalesce((p_payload->>'sold_at')::timestamptz, now()),
      p_notes => 'From ' || v_key.name || coalesce(' · ' || nullif(left(p_payload->>'reference', 80), ''), ''),
      p_payments => case when v_paid > 0 then jsonb_build_array(jsonb_build_object(
        'amount', v_paid, 'method_name', coalesce(p_payload->>'method', p_payload->>'payment_method', 'Online'), 'method_kind', 'other',
        'paid_at', coalesce((p_payload->>'sold_at')::timestamptz, now()))) else '[]'::jsonb end);
    v_out := v_out - 'cost_total' - 'gross_profit';
  elsif p_kind = 'expense' then
    select id into v_cat from public.categories
     where business_id = v_key.business_id and kind = 'expense' and lower(name) = lower(p_payload->>'category') limit 1;
    v_out := public.record_expense(
      p_business_id => v_key.business_id, p_amount => round((p_payload->>'amount')::numeric, 2), p_category_id => v_cat,
      p_description => left(coalesce(p_payload->>'description', 'From ' || v_key.name), 300),
      p_spent_at => coalesce((p_payload->>'spent_at')::timestamptz, now()));
  elsif p_kind in ('cancel_sale', 'cancel_expense') then
    -- Only records that arrived through a connection can be cancelled by one.
    select coalesce(result->>'sale_id', result->>'id')::uuid into v_ref from public.integration_events
     where business_id = v_key.business_id and kind = replace(p_kind, 'cancel_', '')
       and external_id = left(p_external_id, 200) and api_key_id is not null;
    if v_ref is null then raise exception 'nothing has been recorded with that external_id'; end if;
    if p_kind = 'cancel_sale' then
      v_out := public.void_sale(v_key.business_id, v_ref, left(coalesce(p_payload->>'reason', 'Cancelled by ' || v_key.name), 300));
    elsif exists (select 1 from public.expenses where id = v_ref and status = 'recorded') then
      v_out := public.void_expense(v_key.business_id, v_ref, left(coalesce(p_payload->>'reason', 'Cancelled by ' || v_key.name), 300));
    else
      v_out := jsonb_build_object('id', v_ref, 'status', 'void');
    end if;
  else
    raise exception 'unknown record type';
  end if;

  update public.integration_events set result = v_out where id = v_event;
  update public.api_keys set last_used_at = now() where id = v_key.id;
  return v_out;
end;
$$;

-- Lets another app check a key, and show whose books it opens, before saving it.
create or replace function public.api_check(p_key_hash text)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_name text;
begin
  select b.name into v_name from public.api_keys k join public.businesses b on b.id = k.business_id
   where k.key_hash = p_key_hash and k.revoked_at is null;
  if not found then raise exception 'invalid api key' using errcode = '28000'; end if;
  return jsonb_build_object('business', v_name);
end;
$$;

revoke all on function public.api_ingest(text, text, text, jsonb) from public;
grant execute on function public.api_ingest(text, text, text, jsonb) to anon, authenticated;
revoke all on function public.api_check(text) from public;
grant execute on function public.api_check(text) to anon, authenticated;
