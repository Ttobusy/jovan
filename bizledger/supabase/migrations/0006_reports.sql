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
