create table if not exists public.jovan_vendor_product_costs (
  store_id text not null references public.jovan_public_stores(store_id) on delete cascade,
  product_id text not null,
  vendor_id uuid not null references auth.users(id) on delete cascade,
  cost_kobo bigint not null check (cost_kobo >= 0),
  updated_at timestamptz not null default now(),
  primary key (store_id, product_id)
);

alter table public.jovan_vendor_product_costs enable row level security;
revoke all on public.jovan_vendor_product_costs from public, anon, authenticated;
grant select, insert, update, delete on public.jovan_vendor_product_costs to service_role;
create index if not exists jovan_vendor_product_costs_vendor_idx
  on public.jovan_vendor_product_costs (vendor_id, store_id);

alter table public.jovan_payment_orders
  add column if not exists delivery_fee_kobo bigint not null default 0 check (delivery_fee_kobo >= 0),
  add column if not exists discount_kobo bigint not null default 0 check (discount_kobo >= 0),
  add column if not exists refund_amount_kobo bigint not null default 0 check (refund_amount_kobo >= 0),
  add column if not exists delivery_cost_vendor_kobo bigint not null default 0 check (delivery_cost_vendor_kobo >= 0),
  add column if not exists cancelled_at timestamptz;

create table if not exists public.jovan_payment_order_timeline (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.jovan_payment_orders(id) on delete cascade,
  event_type text not null check (event_type in ('created', 'payment', 'fulfillment', 'payout', 'refund', 'dispute')),
  from_status text,
  to_status text not null,
  created_at timestamptz not null default now()
);
create index if not exists jovan_payment_order_timeline_order_idx
  on public.jovan_payment_order_timeline (order_id, created_at);

create table if not exists public.jovan_financial_ledger (
  id bigint generated always as identity primary key,
  source_key text not null unique,
  source_type text not null check (source_type in (
    'sale', 'commission', 'gateway_fee', 'cogs', 'refund', 'vendor_payout',
    'vendor_expense', 'subscription_revenue', 'platform_cost', 'ai_cost'
  )),
  vendor_id uuid references auth.users(id) on delete set null,
  order_id uuid references public.jovan_payment_orders(id) on delete set null,
  amount_kobo bigint not null check (amount_kobo <> 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  occurred_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists jovan_financial_ledger_vendor_date_idx
  on public.jovan_financial_ledger (vendor_id, occurred_at desc);
create index if not exists jovan_financial_ledger_type_date_idx
  on public.jovan_financial_ledger (source_type, occurred_at desc);
create index if not exists jovan_financial_ledger_order_idx
  on public.jovan_financial_ledger (order_id, source_type);

create table if not exists public.jovan_vendor_expenses (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references auth.users(id) on delete cascade,
  amount_kobo bigint not null check (amount_kobo > 0),
  category text not null check (category in ('rent', 'advertising', 'packaging', 'transport', 'materials', 'utilities', 'other')),
  note text not null default '' check (length(note) <= 500),
  incurred_on date not null,
  voided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists jovan_vendor_expenses_vendor_date_idx
  on public.jovan_vendor_expenses (vendor_id, incurred_on desc)
  where voided_at is null;

create table if not exists public.jovan_platform_costs (
  id uuid primary key default gen_random_uuid(),
  amount_kobo bigint not null check (amount_kobo > 0),
  category text not null check (category in ('hosting', 'marketing', 'support', 'operations', 'other')),
  note text not null default '' check (length(note) <= 500),
  incurred_on date not null,
  created_by uuid not null references auth.users(id),
  voided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists jovan_platform_costs_date_idx
  on public.jovan_platform_costs (incurred_on desc)
  where voided_at is null;

create table if not exists public.jovan_store_analytics_events (
  event_id uuid primary key,
  store_id text not null references public.jovan_public_stores(store_id) on delete cascade,
  vendor_id uuid not null references auth.users(id) on delete cascade,
  visitor_key text not null check (visitor_key ~ '^[a-f0-9]{64}$'),
  event_type text not null check (event_type in ('store_visit', 'product_view', 'add_to_cart', 'checkout_started', 'order_paid')),
  product_id text,
  order_id uuid references public.jovan_payment_orders(id) on delete set null,
  source text not null default 'direct' check (source in ('direct', 'search', 'social', 'referral', 'jovan')),
  consent_version text not null default 'v1',
  occurred_at timestamptz not null default now()
);
create index if not exists jovan_store_analytics_vendor_date_idx
  on public.jovan_store_analytics_events (vendor_id, occurred_at desc, event_type);
create index if not exists jovan_store_analytics_store_date_idx
  on public.jovan_store_analytics_events (store_id, occurred_at desc);
create index if not exists jovan_store_analytics_visitor_daily_idx
  on public.jovan_store_analytics_events (store_id, visitor_key, occurred_at desc);
create unique index if not exists jovan_store_analytics_paid_order_unique_idx
  on public.jovan_store_analytics_events (order_id)
  where event_type = 'order_paid' and order_id is not null;

create table if not exists public.jovan_vendor_lifecycle (
  vendor_id uuid primary key references auth.users(id) on delete cascade,
  signed_up_at timestamptz not null,
  first_store_at timestamptz,
  first_product_at timestamptz,
  first_sale_at timestamptz,
  store_deleted_at timestamptz,
  category text,
  city text,
  updated_at timestamptz not null default now()
);
alter table public.jovan_vendor_lifecycle enable row level security;
revoke all on public.jovan_vendor_lifecycle from public, anon, authenticated;
grant select, insert, update on public.jovan_vendor_lifecycle to service_role;
create index if not exists jovan_vendor_lifecycle_signup_idx
  on public.jovan_vendor_lifecycle (signed_up_at desc);
create index if not exists jovan_vendor_lifecycle_first_sale_idx
  on public.jovan_vendor_lifecycle (first_sale_at desc)
  where first_sale_at is not null;

alter table public.jovan_ai_studio_events
  add column if not exists cost_ngn_kobo bigint check (cost_ngn_kobo is null or cost_ngn_kobo >= 0);

alter table public.jovan_payment_order_timeline enable row level security;
alter table public.jovan_financial_ledger enable row level security;
alter table public.jovan_vendor_expenses enable row level security;
alter table public.jovan_platform_costs enable row level security;
alter table public.jovan_store_analytics_events enable row level security;
revoke all on public.jovan_payment_order_timeline, public.jovan_financial_ledger,
  public.jovan_vendor_expenses, public.jovan_platform_costs,
  public.jovan_store_analytics_events from public, anon, authenticated;
grant select, insert on public.jovan_payment_order_timeline to service_role;
grant select, insert on public.jovan_financial_ledger to service_role;
grant select, insert, update on public.jovan_vendor_expenses to service_role;
grant select, insert, update on public.jovan_platform_costs to service_role;
grant select, insert, delete on public.jovan_store_analytics_events to service_role;

create or replace function public.jovan_capture_vendor_signup()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.raw_app_meta_data ->> 'role' = 'vendor' then
    insert into public.jovan_vendor_lifecycle (vendor_id, signed_up_at)
    values (new.id, new.created_at)
    on conflict (vendor_id) do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists jovan_capture_vendor_signup on auth.users;
create trigger jovan_capture_vendor_signup
  after insert on auth.users
  for each row execute function public.jovan_capture_vendor_signup();

insert into public.jovan_vendor_lifecycle (vendor_id, signed_up_at)
select id, created_at from auth.users
 where raw_app_meta_data ->> 'role' = 'vendor'
on conflict (vendor_id) do nothing;

create or replace function public.jovan_capture_vendor_store_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  listing_total integer;
  listing_category text;
begin
  if tg_op = 'UPDATE' and old.owner_id is not null and new.deleted_at is not null
     and old.deleted_at is null then
    update public.jovan_vendor_lifecycle
       set store_deleted_at = coalesce(store_deleted_at, now()), updated_at = now()
     where vendor_id = old.owner_id;
    return new;
  end if;
  if new.owner_id is null or new.deleted_at is not null then return new; end if;
  listing_total :=
    case when jsonb_typeof(new.store_data -> 'products') = 'array'
      then jsonb_array_length(new.store_data -> 'products') else 0 end
    + case when jsonb_typeof(new.store_data -> 'portfolio') = 'array'
      then jsonb_array_length(new.store_data -> 'portfolio') else 0 end;
  listing_category := coalesce(new.store_data ->> 'category', 'Other');
  insert into public.jovan_vendor_lifecycle (
    vendor_id, signed_up_at, first_store_at, first_product_at, category, updated_at
  )
  select new.owner_id, coalesce(users.created_at, now()), coalesce(new.created_at, now()),
         case when listing_total > 0 then coalesce(new.updated_at, now()) else null end,
         listing_category, now()
    from auth.users users where users.id = new.owner_id
  on conflict (vendor_id) do update
     set first_store_at = coalesce(public.jovan_vendor_lifecycle.first_store_at, excluded.first_store_at),
         first_product_at = coalesce(public.jovan_vendor_lifecycle.first_product_at, excluded.first_product_at),
         category = excluded.category,
         store_deleted_at = null,
         updated_at = now();
  return new;
end;
$$;
drop trigger if exists jovan_capture_vendor_store_lifecycle_insert on public.jovan_public_stores;
create trigger jovan_capture_vendor_store_lifecycle_insert
  after insert
  on public.jovan_public_stores
  for each row execute function public.jovan_capture_vendor_store_lifecycle();
drop trigger if exists jovan_capture_vendor_store_lifecycle_update on public.jovan_public_stores;
create trigger jovan_capture_vendor_store_lifecycle_update
  after update of owner_id, deleted_at, store_data
  on public.jovan_public_stores
  for each row execute function public.jovan_capture_vendor_store_lifecycle();

create or replace function public.jovan_capture_payment_order_timeline()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.jovan_payment_order_timeline (order_id, event_type, to_status)
    values (new.id, 'created', new.payment_status);
    return new;
  end if;

  if old.payment_status is distinct from new.payment_status then
    insert into public.jovan_payment_order_timeline (order_id, event_type, from_status, to_status)
    values (new.id, case when new.payment_status in ('refund_pending', 'refunded') then 'refund' else 'payment' end,
            old.payment_status, new.payment_status);
  end if;
  if old.fulfillment_status is distinct from new.fulfillment_status then
    insert into public.jovan_payment_order_timeline (order_id, event_type, from_status, to_status)
    values (new.id, 'fulfillment', old.fulfillment_status, new.fulfillment_status);
  end if;
  if old.payout_status is distinct from new.payout_status then
    insert into public.jovan_payment_order_timeline (order_id, event_type, from_status, to_status)
    values (new.id, 'payout', old.payout_status, new.payout_status);
  end if;
  if old.dispute_status is distinct from new.dispute_status then
    insert into public.jovan_payment_order_timeline (order_id, event_type, from_status, to_status)
    values (new.id, 'dispute', old.dispute_status, new.dispute_status);
  end if;
  return new;
end;
$$;

drop trigger if exists jovan_capture_payment_order_timeline_insert on public.jovan_payment_orders;
create trigger jovan_capture_payment_order_timeline_insert
  after insert
  on public.jovan_payment_orders
  for each row execute function public.jovan_capture_payment_order_timeline();
drop trigger if exists jovan_capture_payment_order_timeline_update on public.jovan_payment_orders;
create trigger jovan_capture_payment_order_timeline_update
  after update of payment_status, fulfillment_status, payout_status, dispute_status
  on public.jovan_payment_orders
  for each row execute function public.jovan_capture_payment_order_timeline();

create or replace function public.jovan_capture_payment_ledger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  item jsonb;
  amount_refunded bigint;
  commission_reversed bigint;
begin
  if old.payment_status <> 'paid' and new.payment_status = 'paid' then
    update public.jovan_vendor_lifecycle
       set first_sale_at = coalesce(first_sale_at, coalesce(new.paid_at, now())),
           updated_at = now()
     where vendor_id = new.vendor_id;
    insert into public.jovan_financial_ledger (source_key, source_type, vendor_id, order_id, amount_kobo, occurred_at)
    values ('sale:' || new.id::text, 'sale', new.vendor_id, new.id, new.amount_kobo, coalesce(new.paid_at, now()))
    on conflict (source_key) do nothing;
    if new.commission_kobo > 0 then
      insert into public.jovan_financial_ledger (source_key, source_type, vendor_id, order_id, amount_kobo, occurred_at)
      values ('commission:' || new.id::text, 'commission', new.vendor_id, new.id,
              new.commission_kobo, coalesce(new.paid_at, now()))
      on conflict (source_key) do nothing;
    end if;
    if new.provider_fee_kobo > 0 then
      insert into public.jovan_financial_ledger (source_key, source_type, vendor_id, order_id, amount_kobo, occurred_at)
      values ('gateway-fee:' || new.id::text, 'gateway_fee', new.vendor_id, new.id,
              -new.provider_fee_kobo, coalesce(new.paid_at, now()))
      on conflict (source_key) do nothing;
    end if;
    for item in select value from jsonb_array_elements(new.items)
    loop
      if jsonb_typeof(item -> 'cost_at_purchase_kobo') = 'number'
         and (item ->> 'cost_at_purchase_kobo')::bigint > 0 then
        insert into public.jovan_financial_ledger (source_key, source_type, vendor_id, order_id, amount_kobo, occurred_at, metadata)
        values (
          'cogs:' || new.id::text || ':' || left(coalesce(item ->> 'product_id', 'item'), 120),
          'cogs', new.vendor_id, new.id,
          -((item ->> 'cost_at_purchase_kobo')::bigint * (item ->> 'quantity')::integer),
          coalesce(new.paid_at, now()),
          jsonb_build_object('product_id', item ->> 'product_id')
        )
        on conflict (source_key) do nothing;
      end if;
    end loop;
  end if;

  if new.refund_amount_kobo > old.refund_amount_kobo then
    amount_refunded := new.refund_amount_kobo - old.refund_amount_kobo;
    commission_reversed :=
      round(new.commission_kobo * new.refund_amount_kobo::numeric / new.amount_kobo)::bigint
      - round(new.commission_kobo * old.refund_amount_kobo::numeric / new.amount_kobo)::bigint;
    insert into public.jovan_financial_ledger (source_key, source_type, vendor_id, order_id, amount_kobo)
    values ('refund:' || new.id::text || ':' || new.refund_amount_kobo::text,
            'refund', new.vendor_id, new.id, -amount_refunded)
    on conflict (source_key) do nothing;
    if commission_reversed > 0 then
      insert into public.jovan_financial_ledger (source_key, source_type, vendor_id, order_id, amount_kobo)
      values ('commission-reversal:' || new.id::text || ':' || new.refund_amount_kobo::text,
              'commission', new.vendor_id, new.id, -commission_reversed)
      on conflict (source_key) do nothing;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists jovan_capture_payment_ledger on public.jovan_payment_orders;
create trigger jovan_capture_payment_ledger
  after update of payment_status, refund_amount_kobo on public.jovan_payment_orders
  for each row execute function public.jovan_capture_payment_ledger();

create or replace function public.jovan_capture_vendor_payout_ledger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if old.status is distinct from new.status and new.status = 'paid' then
    insert into public.jovan_financial_ledger (source_key, source_type, vendor_id, order_id, amount_kobo, occurred_at)
    values ('vendor-payout:' || new.reference, 'vendor_payout', new.vendor_id, new.order_id,
            -new.amount_kobo, coalesce(new.updated_at, now()))
    on conflict (source_key) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists jovan_capture_vendor_payout_ledger on public.jovan_vendor_payouts;
create trigger jovan_capture_vendor_payout_ledger
  after update of status on public.jovan_vendor_payouts
  for each row execute function public.jovan_capture_vendor_payout_ledger();

create or replace function public.jovan_capture_vendor_expense_ledger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.jovan_financial_ledger (source_key, source_type, vendor_id, amount_kobo, occurred_at, metadata)
    values ('vendor-expense:' || new.id::text, 'vendor_expense', new.vendor_id, -new.amount_kobo,
            new.incurred_on::timestamp at time zone 'Africa/Lagos', jsonb_build_object('category', new.category));
    return new;
  end if;
  if old.voided_at is null and new.voided_at is not null then
    insert into public.jovan_financial_ledger (source_key, source_type, vendor_id, amount_kobo, occurred_at, metadata)
    values ('vendor-expense-void:' || new.id::text, 'vendor_expense', new.vendor_id, new.amount_kobo,
            now(), jsonb_build_object('reverses', new.id));
  end if;
  return new;
end;
$$;

drop trigger if exists jovan_capture_vendor_expense_ledger_insert on public.jovan_vendor_expenses;
create trigger jovan_capture_vendor_expense_ledger_insert
  after insert on public.jovan_vendor_expenses
  for each row execute function public.jovan_capture_vendor_expense_ledger();
drop trigger if exists jovan_capture_vendor_expense_ledger_void on public.jovan_vendor_expenses;
create trigger jovan_capture_vendor_expense_ledger_void
  after update of voided_at on public.jovan_vendor_expenses
  for each row execute function public.jovan_capture_vendor_expense_ledger();

create or replace function public.jovan_capture_platform_cost_ledger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.jovan_financial_ledger (source_key, source_type, amount_kobo, occurred_at, metadata)
    values ('platform-cost:' || new.id::text, 'platform_cost', -new.amount_kobo,
            new.incurred_on::timestamp at time zone 'Africa/Lagos', jsonb_build_object('category', new.category));
    return new;
  end if;
  if old.voided_at is null and new.voided_at is not null then
    insert into public.jovan_financial_ledger (source_key, source_type, amount_kobo, occurred_at, metadata)
    values ('platform-cost-void:' || new.id::text, 'platform_cost', new.amount_kobo,
            now(), jsonb_build_object('reverses', new.id));
  end if;
  return new;
end;
$$;

drop trigger if exists jovan_capture_platform_cost_ledger_insert on public.jovan_platform_costs;
create trigger jovan_capture_platform_cost_ledger_insert
  after insert on public.jovan_platform_costs
  for each row execute function public.jovan_capture_platform_cost_ledger();
drop trigger if exists jovan_capture_platform_cost_ledger_void on public.jovan_platform_costs;
create trigger jovan_capture_platform_cost_ledger_void
  after update of voided_at on public.jovan_platform_costs
  for each row execute function public.jovan_capture_platform_cost_ledger();

insert into public.jovan_payment_order_timeline (order_id, event_type, to_status, created_at)
select id, 'created', payment_status, created_at
  from public.jovan_payment_orders o
 where not exists (
   select 1 from public.jovan_payment_order_timeline t
    where t.order_id = o.id and t.event_type = 'created'
 );

insert into public.jovan_financial_ledger (source_key, source_type, vendor_id, order_id, amount_kobo, occurred_at)
select 'sale:' || id::text, 'sale', vendor_id, id, amount_kobo, coalesce(paid_at, created_at)
  from public.jovan_payment_orders where payment_status in ('paid', 'refunded')
on conflict (source_key) do nothing;
insert into public.jovan_financial_ledger (source_key, source_type, vendor_id, order_id, amount_kobo, occurred_at)
select 'vendor-payout:' || reference, 'vendor_payout', vendor_id, order_id, -amount_kobo, coalesce(updated_at, created_at)
  from public.jovan_vendor_payouts where status = 'paid'
on conflict (source_key) do nothing;
insert into public.jovan_financial_ledger (source_key, source_type, vendor_id, order_id, amount_kobo, occurred_at)
select 'commission:' || id::text, 'commission', vendor_id, id, commission_kobo, coalesce(paid_at, created_at)
  from public.jovan_payment_orders where payment_status in ('paid', 'refunded') and commission_kobo > 0
on conflict (source_key) do nothing;
insert into public.jovan_financial_ledger (source_key, source_type, vendor_id, order_id, amount_kobo, occurred_at)
select 'gateway-fee:' || id::text, 'gateway_fee', vendor_id, id, -provider_fee_kobo, coalesce(paid_at, created_at)
  from public.jovan_payment_orders
 where payment_status in ('paid', 'refunded') and provider_fee_kobo > 0
on conflict (source_key) do nothing;
insert into public.jovan_financial_ledger (source_key, source_type, vendor_id, order_id, amount_kobo, occurred_at)
select 'refund:' || id::text || ':' || refund_amount_kobo::text,
       'refund', vendor_id, id, -refund_amount_kobo, coalesce(refunded_at, updated_at)
  from public.jovan_payment_orders where refund_amount_kobo > 0
on conflict (source_key) do nothing;
insert into public.jovan_financial_ledger (source_key, source_type, vendor_id, order_id, amount_kobo, occurred_at)
select 'commission-reversal:' || id::text || ':' || refund_amount_kobo::text,
       'commission', vendor_id, id,
       -round(commission_kobo * refund_amount_kobo::numeric / amount_kobo)::bigint,
       coalesce(refunded_at, updated_at)
  from public.jovan_payment_orders
 where refund_amount_kobo > 0 and commission_kobo > 0
on conflict (source_key) do nothing;
insert into public.jovan_financial_ledger (source_key, source_type, vendor_id, order_id, amount_kobo, occurred_at, metadata)
select 'cogs:' || payment.id::text || ':' || left(coalesce(item.value ->> 'product_id', 'item'), 120),
       'cogs', payment.vendor_id, payment.id,
       -((item.value ->> 'cost_at_purchase_kobo')::bigint * (item.value ->> 'quantity')::integer),
       coalesce(payment.paid_at, payment.created_at),
       jsonb_build_object('product_id', item.value ->> 'product_id')
  from public.jovan_payment_orders payment
  cross join lateral jsonb_array_elements(payment.items) as item(value)
 where payment.payment_status in ('paid', 'refunded')
   and jsonb_typeof(item.value -> 'cost_at_purchase_kobo') = 'number'
   and (item.value ->> 'cost_at_purchase_kobo')::bigint > 0
on conflict (source_key) do nothing;
