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
