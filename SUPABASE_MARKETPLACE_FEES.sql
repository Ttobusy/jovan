-- Apply after SUPABASE_PAYMENTS.sql. Safe to re-run.
-- Replaces tier-based fees with per-product category rates on verified orders.
-- Existing order snapshots and active vendor-specific rate overrides are preserved.
begin;

create table if not exists public.jovan_product_commission_rates (
  category text primary key,
  display_name text not null unique,
  basis_points integer not null check (basis_points >= 0 and basis_points <= 2200),
  updated_at timestamptz not null default now()
);

insert into public.jovan_product_commission_rates (category, display_name, basis_points)
values
  ('audio_hifi', 'Audio & Hi-Fi', 1400),
  ('beauty_appliances', 'Beauty Appliances', 1200),
  ('cameras', 'Cameras', 1100),
  ('desktop_peripherals', 'Desktop & Peripherals', 1100),
  ('diapers', 'Diapers', 1900),
  ('electronics_accessories', 'Electronics Accessories', 1600),
  ('fashion', 'Fashion', 1700),
  ('gaming_consoles', 'Gaming Consoles', 1100),
  ('generators', 'Generators', 1100),
  ('grocery', 'Grocery', 2200),
  ('health_beauty', 'Health & Beauty', 1900),
  ('hifi_stereo', 'Hi-Fi & Stereo', 1400),
  ('home', 'Home', 2000),
  ('kids_baby', 'Kids & Baby', 1600),
  ('kitchen_dining', 'Kitchen & Dining', 2000),
  ('laptops', 'Laptops', 800),
  ('large_appliances', 'Large Appliances', 1100),
  ('lighting_home', 'Lighting & Home', 2000),
  ('luggage_travel', 'Luggage & Travel', 1600),
  ('mobile_accessories', 'Mobile Accessories', 1600),
  ('mobile_phones', 'Mobile Phones', 700),
  ('musical_instruments', 'Musical Instruments', 1600),
  ('others', 'Others', 1600),
  ('small_appliances', 'Small Appliances', 1300),
  ('sporting_goods', 'Sporting Goods', 1600),
  ('tablets', 'Tablets', 1100),
  ('televisions', 'Televisions', 800),
  ('tobacco', 'Tobacco', 1600),
  ('video_games', 'Video Games', 1600)
on conflict (category) do update
set display_name = excluded.display_name,
    basis_points = excluded.basis_points,
    updated_at = now();

alter table public.jovan_product_commission_rates enable row level security;
revoke all on public.jovan_product_commission_rates from public, anon, authenticated;
grant select, insert, update, delete on public.jovan_product_commission_rates to service_role;

create or replace function public.jovan_create_payment_order(
  p_order_id uuid,
  p_reference text,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_delivery_address text,
  p_store_id text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_store public.jovan_public_stores%rowtype;
  v_plan text;
  v_trial_ends_at timestamptz;
  v_plan_expires_at timestamptz;
  v_rate_override integer;
  v_rate integer;
  v_item_rate integer;
  v_category text;
  v_item jsonb;
  v_product jsonb;
  v_product_id text;
  v_quantity integer;
  v_stock integer;
  v_reserved integer;
  v_recent_orders integer;
  v_cost_kobo bigint;
  v_price numeric;
  v_line_total bigint;
  v_line_commission bigint;
  v_total bigint := 0;
  v_total_commission bigint := 0;
  v_items jsonb := '[]'::jsonb;
  v_reservations jsonb := '[]'::jsonb;
  v_order jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role required';
  end if;
  if p_order_id is null or p_reference is null or length(p_reference) > 120
    or p_customer_id is null or p_store_id is null or length(p_store_id) > 120
    or p_items is null or jsonb_typeof(p_items) <> 'array'
    or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 30
    or length(trim(coalesce(p_delivery_address, ''))) < 5
    or length(p_delivery_address) > 1000
    or length(trim(coalesce(p_customer_name, ''))) < 1
    or length(p_customer_name) > 160
    or length(coalesce(p_customer_email, '')) > 320
    or length(coalesce(p_customer_phone, '')) > 40 then
    raise exception 'Invalid payment order details';
  end if;

  select * into v_store
    from public.jovan_public_stores
   where store_id = p_store_id and deleted_at is null
   for share;
  if not found or v_store.owner_id is null then
    raise exception 'Store is unavailable';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_customer_id::text), hashtext('checkout_velocity'));
  select count(*) into v_recent_orders
    from public.jovan_payment_orders
   where customer_id = p_customer_id
     and created_at > now() - interval '15 minutes';
  if v_recent_orders >= 10 then
    raise exception 'Too many checkout attempts. Wait a few minutes and try again.';
  end if;

  select plan.tier, plan.trial_ends_at, plan.expires_at, plan.commission_rate_bps_override
    into v_plan, v_trial_ends_at, v_plan_expires_at, v_rate_override
    from public.jovan_vendor_payment_plans plan
   where plan.vendor_id = v_store.owner_id;
  if v_trial_ends_at is null then raise exception 'Vendor payment plan is not configured'; end if;
  v_plan := coalesce(v_plan, 'free');
  if v_plan_expires_at is not null and v_plan_expires_at <= now() then
    v_plan := 'free';
    v_rate_override := null;
  end if;

  for v_item in
    select item.value from jsonb_array_elements(p_items) as item(value)
     order by item.value ->> 'product_id'
  loop
    v_product_id := trim(coalesce(v_item ->> 'product_id', ''));
    if v_product_id = '' or length(v_product_id) > 120
      or (v_item ->> 'quantity') !~ '^[0-9]+$' then
      raise exception 'Invalid cart item';
    end if;
    v_quantity := (v_item ->> 'quantity')::integer;
    if v_quantity < 1 or v_quantity > 99
      or exists (
        select 1
          from jsonb_array_elements(p_items) as duplicate_item(value)
         where duplicate_item.value ->> 'product_id' = v_product_id
         group by duplicate_item.value ->> 'product_id'
        having count(*) > 1
      ) then
      raise exception 'Invalid or duplicate cart quantity';
    end if;

    perform pg_advisory_xact_lock(hashtext(p_store_id), hashtext(v_product_id));
    select product.value into v_product
      from jsonb_array_elements(coalesce(v_store.store_data -> 'products', '[]'::jsonb)) as product(value)
     where product.value ->> 'id' = v_product_id
       and coalesce(product.value ->> 'kind', 'product') <> 'service'
     limit 1;
    if v_product is null
      or upper(coalesce(v_product ->> 'currency', 'NGN')) <> 'NGN'
      or coalesce(v_product ->> 'price', '') !~ '^[0-9]+([.][0-9]{1,2})?$' then
      raise exception 'Product is unavailable for NGN checkout';
    end if;
    select cost_kobo into v_cost_kobo
      from public.jovan_vendor_product_costs
     where store_id = p_store_id
       and product_id = v_product_id
       and vendor_id = v_store.owner_id;
    v_price := (v_product ->> 'price')::numeric;
    if v_price <= 0 or v_price > 1000000000 then
      raise exception 'Product price is outside checkout limits';
    end if;
    v_line_total := round(v_price * 100)::bigint * v_quantity;
    v_category := coalesce(nullif(v_product ->> 'commissionCategory', ''), 'others');
    if v_rate_override is not null then
      v_item_rate := v_rate_override;
    else
      select basis_points into v_item_rate
        from public.jovan_product_commission_rates
       where category = v_category;
    end if;
    if v_item_rate is null then raise exception 'Product commission category is not configured'; end if;
    v_line_commission := round(v_line_total * v_item_rate / 10000.0)::bigint;
    v_total_commission := v_total_commission + v_line_commission;

    if coalesce(v_product ->> 'stock', '') <> '' and v_product ->> 'stock' <> 'null' then
      if (v_product ->> 'stock') !~ '^[0-9]+$' then raise exception 'Product stock is invalid'; end if;
      v_stock := (v_product ->> 'stock')::integer;
      select coalesce(sum(quantity), 0)::integer into v_reserved
        from public.jovan_payment_stock_reservations
       where store_id = p_store_id and product_id = v_product_id
         and status in ('reserved', 'committed')
         and (status = 'committed' or expires_at > now());
      if v_stock < v_reserved + v_quantity then
        raise exception 'Product does not have enough stock';
      end if;
      v_reservations := v_reservations || jsonb_build_array(jsonb_build_object(
        'product_id', v_product_id, 'quantity', v_quantity
      ));
    end if;

    v_total := v_total + v_line_total;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_product_id,
      'name', left(coalesce(v_product ->> 'name', 'Product'), 160),
      'quantity', v_quantity,
      'unit_price_kobo', round(v_price * 100)::bigint,
      'line_total_kobo', v_line_total,
      'commission_category', v_category,
      'commission_rate_bps', v_item_rate,
      'commission_kobo', v_line_commission,
      'cost_at_purchase_kobo', v_cost_kobo
    ));
    v_product := null;
  end loop;

  if v_total <= 0 then raise exception 'Order total must be positive'; end if;
  v_rate := round(v_total_commission * 10000.0 / v_total)::integer;
  insert into public.jovan_payment_orders (
    id, reference, customer_id, vendor_id, store_id, customer_name,
    customer_email, customer_phone, delivery_address, items, amount_kobo,
    commission_kobo, commission_rate_bps
  ) values (
    p_order_id, p_reference, p_customer_id, v_store.owner_id, p_store_id,
    trim(p_customer_name), lower(trim(p_customer_email)), trim(coalesce(p_customer_phone, '')),
    trim(p_delivery_address), v_items, v_total, v_total_commission, v_rate
  ) returning to_jsonb(jovan_payment_orders.*) into v_order;

  insert into public.jovan_payment_stock_reservations (
    order_id, store_id, product_id, quantity, expires_at
  )
  select p_order_id, p_store_id, reservation ->> 'product_id',
         (reservation ->> 'quantity')::integer, now() + interval '30 minutes'
    from jsonb_array_elements(v_reservations) reservation;

  return v_order;
end;
$$;

commit;
