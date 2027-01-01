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
