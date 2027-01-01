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
