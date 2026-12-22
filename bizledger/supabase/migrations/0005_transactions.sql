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
