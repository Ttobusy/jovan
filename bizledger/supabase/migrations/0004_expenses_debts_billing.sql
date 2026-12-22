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
