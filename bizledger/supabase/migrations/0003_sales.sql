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
