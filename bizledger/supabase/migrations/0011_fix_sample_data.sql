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
