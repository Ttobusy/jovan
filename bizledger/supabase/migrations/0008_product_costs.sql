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
