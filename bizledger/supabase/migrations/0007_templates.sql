-- ============================================================================
-- BizLedger · 0007 signup, templates, onboarding seed data
-- ============================================================================

-- auto-create a profile row for every auth user
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, phone)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
          new.phone)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- default seed data per template
-- ---------------------------------------------------------------------------
create or replace function public.apply_template(p_business_id uuid, p_template text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cats text[];
  v_units text[];
  v_methods jsonb;
  v_products jsonb;
  v_cat text;
  v_cat_id uuid;
  v_unit text;
  v_unit_id uuid;
  v_m jsonb;
  v_p jsonb;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  case p_template
    when 'restaurant' then
      v_cats := array['Food','Drinks','Staff wages','Rent','Utilities','Transport','Other'];
      v_units := array['plate','plate(s)','cup','bottle','packet','hour'];
      v_products := '[
        {"name":"Jollof rice","price":2500,"cost":1200,"track":true,"qty":50,"threshold":10},
        {"name":"Fried rice","price":2800,"cost":1400,"track":true,"qty":50,"threshold":10},
        {"name":"Chicken","price":1500,"cost":800,"track":true,"qty":30,"threshold":5},
        {"name":"Malt","price":800,"cost":450,"track":true,"qty":48,"threshold":12},
        {"name":"Bottled water","price":500,"cost":250,"track":true,"qty":60,"threshold":12},
        {"name":"Delivery service","price":1000,"cost":0,"track":false,"qty":0,"threshold":0}
      ]'::jsonb;
    when 'salon' then
      v_cats := array['Products','Tools','Staff wages','Rent','Utilities','Transport','Other'];
      v_units := array['session','hour','piece','pack'];
      v_products := '[
        {"name":"Haircut","price":3000,"cost":300,"track":false,"qty":0,"threshold":0},
        {"name":"Barbing","price":2500,"cost":250,"track":false,"qty":0,"threshold":0},
        {"name":"Manicure","price":4000,"cost":600,"track":false,"qty":0,"threshold":0},
        {"name":"Wig revamp","price":15000,"cost":4000,"track":false,"qty":0,"threshold":0},
        {"name":"Hair cream","price":3500,"cost":1800,"track":true,"qty":20,"threshold":5},
        {"name":"Shampoo","price":4500,"cost":2200,"track":true,"qty":15,"threshold":4}
      ]'::jsonb;
    when 'pharmacy' then
      v_cats := array['Drugs','Supplements','Rent','Utilities','Transport','Staff wages','Other'];
      v_units := array['tablet','capsule','bottle','pack','syrup'];
      v_products := '[
        {"name":"Paracetamol 500mg","price":1500,"cost":700,"track":true,"qty":100,"threshold":20},
        {"name":"Ibuprofen 400mg","price":2000,"cost":950,"track":true,"qty":80,"threshold":20},
        {"name":"Amoxil 500mg","price":3500,"cost":1800,"track":true,"qty":60,"threshold":15},
        {"name":"ORS sachet","price":700,"cost":300,"track":true,"qty":120,"threshold":30},
        {"name":"Vitamin C","price":4000,"cost":2000,"track":true,"qty":40,"threshold":10},
        {"name":"Blood pressure check","price":1000,"cost":0,"track":false,"qty":0,"threshold":0}
      ]'::jsonb;
    when 'services' then
      v_cats := array['Subcontractors','Software','Transport','Marketing','Rent','Utilities','Other'];
      v_units := array['hour','day','job','item'];
      v_products := '[
        {"name":"Consultation","price":20000,"cost":0,"track":false,"qty":0,"threshold":0},
        {"name":"Installation","price":35000,"cost":0,"track":false,"qty":0,"threshold":0},
        {"name":"Maintenance visit","price":15000,"cost":0,"track":false,"qty":0,"threshold":0},
        {"name":"Spare part","price":8000,"cost":4500,"track":true,"qty":25,"threshold":5}
      ]'::jsonb;
    else -- retail
      v_cats := array['Stock','Rent','Utilities','Transport','Staff wages','Marketing','Other'];
      v_units := array['piece','pack','carton','kg','litre'];
      v_products := '[
        {"name":"Sample product A","price":5000,"cost":3000,"track":true,"qty":40,"threshold":8},
        {"name":"Sample product B","price":2500,"cost":1200,"track":true,"qty":60,"threshold":10},
        {"name":"Sample product C","price":12000,"cost":7500,"track":true,"qty":20,"threshold":5},
        {"name":"Airtime top-up","price":1000,"cost":970,"track":true,"qty":100,"threshold":20},
        {"name":"Delivery","price":2000,"cost":0,"track":false,"qty":0,"threshold":0}
      ]'::jsonb;
  end case;

  v_methods := '[
    {"name":"Cash","kind":"cash"},
    {"name":"Bank transfer","kind":"transfer"},
    {"name":"POS","kind":"pos"},
    {"name":"Credit","kind":"credit"}
  ]'::jsonb;

  foreach v_cat in array v_cats loop
    insert into public.categories (business_id, name, kind, sort_order)
    values (p_business_id, v_cat, 'expense', 0)
    on conflict (business_id, kind, name) do nothing;
  end loop;

  foreach v_unit in array v_units loop
    insert into public.units (business_id, name, sort_order)
    values (p_business_id, v_unit, 0)
    on conflict (business_id, name) do nothing;
  end loop;

  for v_m in select * from jsonb_array_elements(v_methods) loop
    insert into public.payment_methods (business_id, name, kind, sort_order)
    values (p_business_id, v_m->>'name', v_m->>'kind', 0)
    on conflict (business_id, name) do nothing;
  end loop;

  insert into public.categories (business_id, name, kind, sort_order) values
    (p_business_id, 'Sales', 'sale', 0),
    (p_business_id, 'Services', 'sale', 1),
    (p_business_id, 'General', 'product', 0)
  on conflict (business_id, kind, name) do nothing;

  v_cat_id := (select id from public.categories where business_id = p_business_id and kind = 'expense' and name in ('Stock','Drugs','Food','Products','Subcontractors') limit 1);
  v_unit_id := (select id from public.units where business_id = p_business_id limit 1);

  for v_p in select * from jsonb_array_elements(v_products) loop
    insert into public.products (
      business_id, name, type, category_id, unit_id, cost_price, selling_price,
      track_stock, stock_qty, low_stock_threshold, opening_stock_cost, created_by
    ) values (
      p_business_id, v_p->>'name',
      case when (v_p->>'track')::boolean then 'product' else 'service' end,
      v_cat_id, v_unit_id,
      (v_p->>'cost')::numeric, (v_p->>'price')::numeric,
      (v_p->>'track')::boolean, (v_p->>'qty')::numeric, (v_p->>'threshold')::numeric,
      case when (v_p->>'track')::boolean then (v_p->>'cost')::numeric * (v_p->>'qty')::numeric else null end,
      auth.uid()
    );

    if (v_p->>'track')::boolean and (v_p->>'qty')::numeric > 0 then
      insert into public.inventory_movements (business_id, product_id, kind, qty_delta, unit_cost, note, created_by)
      values (p_business_id, (select id from public.products where business_id = p_business_id and name = v_p->>'name' limit 1),
              'opening', (v_p->>'qty')::numeric, (v_p->>'cost')::numeric, 'Opening stock from template', auth.uid());
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- create_business: signup in one transaction
-- ---------------------------------------------------------------------------
create or replace function public.create_business(
  p_name     text,
  p_template text default 'retail',
  p_slug     text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_slug text;
  v_n int := 0;
begin
  if auth.uid() is null then
    raise exception 'you must be signed in' using errcode = '42501';
  end if;
  if p_name is null or char_length(trim(p_name)) = 0 then
    raise exception 'business name is required';
  end if;

  v_slug := coalesce(nullif(trim(p_slug), ''),
    regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '-', 'g'));

  -- make the slug unique for this owner
  while exists (select 1 from public.businesses where slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := regexp_replace(coalesce(nullif(trim(p_slug), ''),
      regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '-', 'g')), '-\d+$', '') || '-' || v_n;
  end loop;

  insert into public.businesses (owner_id, name, slug, template, trial_ends_at, status)
  values (auth.uid(), trim(p_name), v_slug, p_template, now() + interval '14 days', 'trial')
  returning id into v_id;

  insert into public.business_members (business_id, user_id, role)
  values (v_id, auth.uid(), 'owner')
  on conflict do nothing;

  insert into public.subscriptions (business_id, plan_code, status, trial_ends_at,
                                    current_period_start, current_period_end)
  values (v_id, 'trial', 'trial', now() + interval '14 days', now(), now() + interval '14 days');

  perform public.apply_template(v_id, p_template);

  insert into public.audit_logs (business_id, table_name, record_id, action, changes, actor_id)
  values (v_id, 'businesses', v_id::text, 'insert',
          jsonb_build_object('name', p_name, 'template', p_template), auth.uid());

  return jsonb_build_object('id', v_id, 'slug', v_slug, 'name', p_name, 'template', p_template);
end;
$$;

-- ---------------------------------------------------------------------------
-- sample data for demos and tests
-- ---------------------------------------------------------------------------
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
  values (p_business_id, 'Adaeze Obi', '+2348012345678', auth.uid()),
         (p_business_id, 'Tunde Bello', '+2348098765432', auth.uid())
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
            'method_kind', case when v_i % 2 = 0 then 'transfer' else 'cash' end))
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
