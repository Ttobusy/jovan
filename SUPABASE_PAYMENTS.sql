create table if not exists public.jovan_vendor_commission_rates (
  tier text primary key check (tier in ('free', 'pro', 'featured')),
  basis_points integer not null check (basis_points >= 0 and basis_points <= 5000),
  updated_at timestamptz not null default now()
);

insert into public.jovan_vendor_commission_rates (tier, basis_points)
values ('free', 2500), ('pro', 2500), ('featured', 2500)
on conflict (tier) do update
set basis_points = excluded.basis_points,
    updated_at = now();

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

create table if not exists public.jovan_vendor_payment_plans (
  vendor_id uuid primary key,
  tier text not null default 'free' check (tier in ('free', 'pro', 'featured')),
  trial_ends_at timestamptz not null default (now() + interval '12 days'),
  expires_at timestamptz,
  commission_rate_bps_override integer check (commission_rate_bps_override >= 0 and commission_rate_bps_override <= 5000),
  updated_at timestamptz not null default now()
);

insert into public.jovan_vendor_payment_plans (vendor_id, tier, trial_ends_at)
select id, 'free', created_at + interval '12 days'
  from auth.users
 where raw_app_meta_data ->> 'role' = 'vendor'
on conflict (vendor_id) do nothing;

insert into public.jovan_vendor_payment_plans (vendor_id, tier, trial_ends_at)
select distinct owner_id, 'free'
       , now()
  from public.jovan_public_stores
 where owner_id is not null
on conflict (vendor_id) do nothing;

create or replace function public.jovan_create_vendor_payment_plan()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.raw_app_meta_data ->> 'role' = 'vendor' then
    insert into public.jovan_vendor_payment_plans (vendor_id, tier)
    values (new.id, 'free')
    on conflict (vendor_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists jovan_create_vendor_payment_plan on auth.users;
create trigger jovan_create_vendor_payment_plan
  after insert on auth.users
  for each row execute function public.jovan_create_vendor_payment_plan();

create table if not exists public.jovan_payment_orders (
  id uuid primary key,
  reference text not null unique,
  customer_id uuid not null,
  vendor_id uuid not null,
  store_id text not null,
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null default '',
  delivery_address text not null,
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  amount_kobo bigint not null check (amount_kobo > 0),
  commission_kobo bigint not null check (commission_kobo >= 0),
  commission_rate_bps integer not null check (commission_rate_bps >= 0 and commission_rate_bps <= 5000),
  provider_fee_kobo bigint not null default 0 check (provider_fee_kobo >= 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  payment_status text not null default 'pending'
    check (payment_status in ('pending', 'paid', 'failed', 'refund_pending', 'refunded')),
  fulfillment_status text not null default 'awaiting_payment'
    check (fulfillment_status in ('awaiting_payment', 'processing', 'shipped', 'delivered', 'disputed', 'released', 'refunded')),
  payout_status text not null default 'pending'
    check (payout_status in ('pending', 'blocked', 'processing', 'paid', 'failed')),
  dispute_status text not null default 'none'
    check (dispute_status in ('none', 'open', 'resolved', 'rejected')),
  dispute_reason text,
  vendor_response text,
  paystack_transaction_id text,
  paystack_access_code text,
  paid_at timestamptz,
  shipped_at timestamptz,
  auto_release_at timestamptz,
  released_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.jovan_payment_orders
  add column if not exists payment_method text not null default 'jovan_paystack'
    check (payment_method in ('jovan_paystack', 'vendor_paystack_link', 'bank_transfer')),
  add column if not exists vendor_payment_status text not null default 'not_applicable'
    check (vendor_payment_status in ('not_applicable', 'awaiting_payment', 'payment_reported', 'vendor_confirmed', 'vendor_rejected')),
  add column if not exists vendor_payment_details_snapshot jsonb not null default '{}'::jsonb
    check (jsonb_typeof(vendor_payment_details_snapshot) = 'object'),
  add column if not exists customer_payment_reference text
    check (customer_payment_reference is null or length(customer_payment_reference) <= 120),
  add column if not exists vendor_payment_confirmed_at timestamptz,
  add column if not exists vendor_payment_rejection_reason text
    check (vendor_payment_rejection_reason is null or length(vendor_payment_rejection_reason) <= 500);

create index if not exists jovan_payment_orders_customer_idx
  on public.jovan_payment_orders (customer_id, created_at desc);
create index if not exists jovan_payment_orders_vendor_idx
  on public.jovan_payment_orders (vendor_id, created_at desc);
create index if not exists jovan_payment_orders_vendor_external_idx
  on public.jovan_payment_orders (vendor_id, created_at desc)
  where payment_method <> 'jovan_paystack';
create index if not exists jovan_payment_orders_customer_external_idx
  on public.jovan_payment_orders (customer_id, created_at desc)
  where payment_method <> 'jovan_paystack';
create index if not exists jovan_payment_orders_release_idx
  on public.jovan_payment_orders (auto_release_at)
  where payment_status = 'paid' and payout_status in ('pending', 'failed');

create table if not exists public.jovan_vendor_checkout_methods (
  vendor_id uuid primary key references auth.users(id) on delete cascade,
  method text not null check (method in ('vendor_paystack_link', 'bank_transfer')),
  paystack_url text,
  bank_name text,
  account_name text,
  account_number text,
  updated_at timestamptz not null default now(),
  check (
    (method = 'vendor_paystack_link' and paystack_url is not null
      and bank_name is null and account_name is null and account_number is null)
    or
    (method = 'bank_transfer' and paystack_url is null
      and bank_name is not null and account_name is not null and account_number is not null)
  ),
  check (paystack_url is null or length(paystack_url) <= 500),
  check (bank_name is null or length(bank_name) between 2 and 120),
  check (account_name is null or length(account_name) between 2 and 160),
  check (account_number is null or account_number ~ '^[0-9]{10}$')
);
alter table public.jovan_vendor_checkout_methods enable row level security;
revoke all on public.jovan_vendor_checkout_methods from public, anon, authenticated;
grant select, insert, update, delete on public.jovan_vendor_checkout_methods to service_role;

create table if not exists public.jovan_vendor_dashboard_pins (
  vendor_id uuid primary key references auth.users(id) on delete cascade,
  pin_salt text not null check (length(pin_salt) = 32),
  pin_hash text not null check (length(pin_hash) = 128),
  updated_at timestamptz not null default now()
);
alter table public.jovan_vendor_dashboard_pins enable row level security;
revoke all on public.jovan_vendor_dashboard_pins from public, anon, authenticated;
grant select, insert, update, delete on public.jovan_vendor_dashboard_pins to service_role;

create table if not exists public.jovan_customer_payment_methods (
  customer_id uuid primary key references auth.users(id) on delete cascade,
  method text not null check (method in ('paystack', 'direct_transfer')),
  paystack_url text,
  bank_name text,
  account_name text,
  account_number text,
  updated_at timestamptz not null default now(),
  check (
    (method = 'paystack' and paystack_url is not null
      and bank_name is null and account_name is null and account_number is null)
    or
    (method = 'direct_transfer' and paystack_url is null
      and bank_name is not null and account_name is not null and account_number is not null)
  ),
  check (paystack_url is null or length(paystack_url) <= 500),
  check (bank_name is null or length(bank_name) between 2 and 120),
  check (account_name is null or length(account_name) between 2 and 160),
  check (account_number is null or account_number ~ '^[0-9]{10}$')
);
alter table public.jovan_customer_payment_methods enable row level security;
revoke all on public.jovan_customer_payment_methods from public, anon, authenticated;
grant select, insert, update, delete on public.jovan_customer_payment_methods to service_role;

create table if not exists public.jovan_vendor_order_email_notifications (
  order_id uuid primary key references public.jovan_payment_orders(id) on delete cascade,
  status text not null check (status in ('processing', 'sent', 'failed')),
  attempts integer not null default 1 check (attempts > 0),
  last_error text check (length(last_error) <= 500),
  sent_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.jovan_vendor_order_email_notifications enable row level security;
revoke all on public.jovan_vendor_order_email_notifications from public, anon, authenticated;
grant select, insert, update, delete on public.jovan_vendor_order_email_notifications to service_role;

create or replace function public.jovan_claim_vendor_order_notification(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_claimed uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Service role required'; end if;
  insert into public.jovan_vendor_order_email_notifications (order_id, status, attempts)
  select p_order_id, 'processing', 1
    from public.jovan_payment_orders
   where id = p_order_id
     and (payment_status = 'paid'
       or (payment_method <> 'jovan_paystack' and vendor_payment_status = 'vendor_confirmed'))
  on conflict (order_id) do update
     set status = 'processing',
         attempts = public.jovan_vendor_order_email_notifications.attempts + 1,
         last_error = null,
         updated_at = now()
   where public.jovan_vendor_order_email_notifications.status = 'failed'
      or (public.jovan_vendor_order_email_notifications.status = 'processing'
          and public.jovan_vendor_order_email_notifications.updated_at < now() - interval '3 minutes')
  returning order_id into v_claimed;
  return v_claimed is not null;
end;
$$;
revoke all on function public.jovan_claim_vendor_order_notification(uuid) from public, anon, authenticated;
grant execute on function public.jovan_claim_vendor_order_notification(uuid) to service_role;

create or replace function public.jovan_vendor_payment_summary(p_vendor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Service role required'; end if;
  if p_vendor_id is null then raise exception 'Vendor id is required'; end if;
  return (
    select jsonb_build_object(
      'paid_orders', count(*),
      'gross_kobo', coalesce(sum(amount_kobo), 0),
      'commission_kobo', coalesce(sum(commission_kobo), 0),
      'provider_fee_kobo', coalesce(sum(provider_fee_kobo), 0),
      'month_orders', count(*) filter (where paid_at >= date_trunc('month', now())),
      'month_gross_kobo', coalesce(sum(amount_kobo) filter (where paid_at >= date_trunc('month', now())), 0),
      'month_commission_kobo', coalesce(sum(commission_kobo) filter (where paid_at >= date_trunc('month', now())), 0),
      'month_provider_fee_kobo', coalesce(sum(provider_fee_kobo) filter (where paid_at >= date_trunc('month', now())), 0)
    )
      from public.jovan_payment_orders
     where vendor_id = p_vendor_id and payment_status = 'paid'
  );
end;
$$;

create table if not exists public.jovan_payment_stock_reservations (
  order_id uuid not null references public.jovan_payment_orders(id) on delete cascade,
  store_id text not null,
  product_id text not null,
  quantity integer not null check (quantity > 0),
  status text not null default 'reserved' check (status in ('reserved', 'committed', 'released')),
  expires_at timestamptz not null,
  primary key (order_id, product_id)
);

create index if not exists jovan_payment_stock_active_idx
  on public.jovan_payment_stock_reservations (store_id, product_id, expires_at)
  where status in ('reserved', 'committed');

create table if not exists public.jovan_vendor_payout_accounts (
  vendor_id uuid primary key,
  bank_name text not null,
  account_name text not null,
  last_four text not null check (last_four ~ '^[0-9]{4}$'),
  recipient_code text not null unique,
  updated_at timestamptz not null default now()
);

create table if not exists public.jovan_vendor_payouts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.jovan_payment_orders(id),
  vendor_id uuid not null,
  amount_kobo bigint not null check (amount_kobo > 0),
  commission_kobo bigint not null check (commission_kobo >= 0),
  provider_fee_kobo bigint not null check (provider_fee_kobo >= 0),
  reference text not null unique,
  transfer_code text,
  status text not null default 'processing'
    check (status in ('processing', 'paid', 'failed', 'reversed')),
  attempts integer not null default 1 check (attempts > 0),
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists jovan_vendor_payouts_vendor_idx
  on public.jovan_vendor_payouts (vendor_id, created_at desc);

create table if not exists public.jovan_payment_webhook_events (
  event_key text primary key,
  event_type text not null,
  status text not null default 'processing' check (status in ('processing', 'processed')),
  processed_at timestamptz not null default now()
);
alter table public.jovan_payment_webhook_events
  add column if not exists status text not null default 'processed'
  check (status in ('processing', 'processed'));

create table if not exists public.jovan_payment_disputes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.jovan_payment_orders(id),
  customer_id uuid not null,
  vendor_id uuid not null,
  kind text not null check (kind in ('delivery', 'refund')),
  reason text not null,
  vendor_response text,
  status text not null default 'open' check (status in ('open', 'resolved', 'rejected')),
  resolution text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.jovan_vendor_commission_rates enable row level security;
alter table public.jovan_product_commission_rates enable row level security;
alter table public.jovan_vendor_payment_plans enable row level security;
alter table public.jovan_payment_orders enable row level security;
alter table public.jovan_payment_stock_reservations enable row level security;
alter table public.jovan_vendor_payout_accounts enable row level security;
alter table public.jovan_vendor_payouts enable row level security;
alter table public.jovan_payment_webhook_events enable row level security;
alter table public.jovan_payment_disputes enable row level security;

revoke all on public.jovan_vendor_commission_rates, public.jovan_product_commission_rates,
  public.jovan_vendor_payment_plans,
  public.jovan_payment_orders, public.jovan_payment_stock_reservations,
  public.jovan_vendor_payout_accounts, public.jovan_vendor_payouts,
  public.jovan_payment_webhook_events, public.jovan_payment_disputes
  from public, anon, authenticated;
grant select, insert, update, delete on public.jovan_vendor_commission_rates,
  public.jovan_product_commission_rates,
  public.jovan_vendor_payment_plans, public.jovan_payment_orders,
  public.jovan_payment_stock_reservations, public.jovan_vendor_payout_accounts,
  public.jovan_vendor_payouts, public.jovan_payment_webhook_events,
  public.jovan_payment_disputes to service_role;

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
      'reviews_enabled', coalesce(v_product -> 'reviewsEnabled', 'true'::jsonb) <> 'false'::jsonb,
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

create or replace function public.jovan_mark_payment_order_paid(
  p_reference text,
  p_transaction_id text,
  p_amount_kobo bigint,
  p_provider_fee_kobo bigint
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.jovan_payment_orders%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Service role required'; end if;
  select * into v_order from public.jovan_payment_orders where reference = p_reference for update;
  if not found then return false; end if;
  if v_order.payment_method <> 'jovan_paystack' then return false; end if;
  if p_amount_kobo <> v_order.amount_kobo or coalesce(p_provider_fee_kobo, 0) < 0 then
    raise exception 'Verified payment amount does not match order';
  end if;
  if v_order.payment_status = 'paid' then return true; end if;
  if v_order.payment_status <> 'pending' then return false; end if;

  update public.jovan_payment_orders
     set payment_status = 'paid',
         fulfillment_status = 'processing',
         payout_status = 'pending',
         provider_fee_kobo = coalesce(p_provider_fee_kobo, 0),
         paystack_transaction_id = p_transaction_id,
         paid_at = now(),
         updated_at = now()
   where id = v_order.id;
  update public.jovan_payment_stock_reservations
     set status = 'committed'
   where order_id = v_order.id and status = 'reserved';
  return true;
end;
$$;

create or replace function public.jovan_fail_payment_order(p_reference text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Service role required'; end if;
  update public.jovan_payment_orders
     set payment_status = 'failed', updated_at = now()
   where reference = p_reference and payment_status = 'pending';
  update public.jovan_payment_stock_reservations r
     set status = 'released'
    from public.jovan_payment_orders o
   where o.reference = p_reference and r.order_id = o.id and r.status = 'reserved';
  return found;
end;
$$;

create or replace function public.jovan_report_vendor_external_payment(
  p_order_id uuid,
  p_customer_id uuid,
  p_customer_reference text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_updated integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Service role required'; end if;
  if length(trim(coalesce(p_customer_reference, ''))) < 3 or length(p_customer_reference) > 120 then
    raise exception 'Payment reference must be 3 to 120 characters';
  end if;
  update public.jovan_payment_orders
     set vendor_payment_status = 'payment_reported',
         customer_payment_reference = trim(p_customer_reference),
         vendor_payment_rejection_reason = null,
         updated_at = now()
   where id = p_order_id
     and customer_id = p_customer_id
     and payment_status = 'pending'
     and payment_method <> 'jovan_paystack'
     and vendor_payment_status = 'awaiting_payment';
  get diagnostics v_updated = row_count;
  if v_updated = 0 then return false; end if;
  update public.jovan_payment_stock_reservations
     set expires_at = now() + interval '2 hours'
   where order_id = p_order_id and status = 'reserved';
  return true;
end;
$$;

create or replace function public.jovan_confirm_vendor_external_payment(
  p_order_id uuid,
  p_vendor_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.jovan_payment_orders%rowtype;
  v_store public.jovan_public_stores%rowtype;
  v_reservation public.jovan_payment_stock_reservations%rowtype;
  v_product jsonb;
  v_stock integer;
  v_reserved integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Service role required'; end if;
  select * into v_order from public.jovan_payment_orders where id = p_order_id for update;
  if not found or v_order.vendor_id <> p_vendor_id
    or v_order.payment_status <> 'pending'
    or v_order.payment_method = 'jovan_paystack' then
    return false;
  end if;
  if v_order.vendor_payment_status = 'vendor_confirmed' then return true; end if;
  if v_order.vendor_payment_status <> 'payment_reported' then return false; end if;

  select * into v_store from public.jovan_public_stores
   where store_id = v_order.store_id and owner_id = p_vendor_id and deleted_at is null
   for update;
  if not found then return false; end if;

  for v_reservation in
    select * from public.jovan_payment_stock_reservations
     where order_id = p_order_id and status = 'reserved'
  loop
    select product.value into v_product
      from jsonb_array_elements(coalesce(v_store.store_data -> 'products', '[]'::jsonb)) as product(value)
     where product.value ->> 'id' = v_reservation.product_id
       and coalesce(product.value ->> 'kind', 'product') <> 'service'
     limit 1;
    if v_product is not null and coalesce(v_product ->> 'stock', '') ~ '^[0-9]+$' then
      v_stock := (v_product ->> 'stock')::integer;
      select coalesce(sum(quantity), 0)::integer into v_reserved
        from public.jovan_payment_stock_reservations
       where store_id = v_order.store_id
         and product_id = v_reservation.product_id
         and order_id <> p_order_id
         and (status = 'committed' or (status = 'reserved' and expires_at > now()));
      if v_stock < v_reserved + v_reservation.quantity then return false; end if;
    end if;
  end loop;

  update public.jovan_payment_stock_reservations
     set status = 'committed'
   where order_id = p_order_id and status = 'reserved';
  update public.jovan_payment_orders
     set vendor_payment_status = 'vendor_confirmed',
         vendor_payment_confirmed_at = now(),
         vendor_payment_rejection_reason = null,
         updated_at = now()
   where id = p_order_id;
  return true;
end;
$$;

create or replace function public.jovan_reject_vendor_external_payment(
  p_order_id uuid,
  p_vendor_id uuid,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_updated integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Service role required'; end if;
  if length(trim(coalesce(p_reason, ''))) < 5 or length(p_reason) > 500 then
    raise exception 'Explain the payment issue in 5 to 500 characters';
  end if;
  update public.jovan_payment_orders
     set vendor_payment_status = 'vendor_rejected',
         vendor_payment_rejection_reason = trim(p_reason),
         updated_at = now()
   where id = p_order_id
     and vendor_id = p_vendor_id
     and payment_status = 'pending'
     and payment_method <> 'jovan_paystack'
     and vendor_payment_status = 'payment_reported';
  get diagnostics v_updated = row_count;
  if v_updated = 0 then return false; end if;
  update public.jovan_payment_stock_reservations
     set status = 'released'
   where order_id = p_order_id and status = 'reserved';
  return true;
end;
$$;

create or replace function public.jovan_prepare_vendor_payout(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.jovan_payment_orders%rowtype;
  v_payout public.jovan_vendor_payouts%rowtype;
  v_net bigint;
  v_reference text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Service role required'; end if;
  select * into v_order from public.jovan_payment_orders where id = p_order_id for update;
  if not found or v_order.payment_status <> 'paid'
    or v_order.dispute_status = 'open'
    or v_order.payout_status in ('paid', 'processing')
    or not (v_order.fulfillment_status = 'delivered' or v_order.auto_release_at <= now())
    or not exists (select 1 from public.jovan_vendor_payout_accounts where vendor_id = v_order.vendor_id) then
    return null;
  end if;
  v_net := v_order.amount_kobo - v_order.commission_kobo - v_order.provider_fee_kobo;
  if v_net <= 0 then raise exception 'Vendor payout is not positive'; end if;
  v_reference := 'jovan_' || replace(v_order.id::text, '-', '');

  insert into public.jovan_vendor_payouts (
    order_id, vendor_id, amount_kobo, commission_kobo, provider_fee_kobo,
    reference, status, attempts
  ) values (
    v_order.id, v_order.vendor_id, v_net, v_order.commission_kobo,
    v_order.provider_fee_kobo, v_reference, 'processing', 1
  )
  on conflict (order_id) do update
     set status = 'processing',
         attempts = public.jovan_vendor_payouts.attempts + 1,
         failure_reason = null,
         updated_at = now()
   where public.jovan_vendor_payouts.status in ('failed', 'reversed')
  returning * into v_payout;
  if not found then return null; end if;

  update public.jovan_payment_orders
     set payout_status = 'processing',
         fulfillment_status = 'released',
         released_at = coalesce(released_at, now()),
         updated_at = now()
   where id = v_order.id;

  return jsonb_build_object(
    'id', v_payout.id,
    'order_id', v_order.id,
    'vendor_id', v_order.vendor_id,
    'amount_kobo', v_net,
    'reference', v_reference
  );
end;
$$;

create or replace function public.jovan_update_payment_fulfillment(
  p_order_id uuid,
  p_actor_id uuid,
  p_action text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.jovan_payment_orders%rowtype;
  v_dispute public.jovan_payment_disputes%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Service role required'; end if;
  select * into v_order from public.jovan_payment_orders where id = p_order_id for update;
  if not found or v_order.payment_status <> 'paid' then return null; end if;

  if p_action = 'ship' then
    if v_order.vendor_id <> p_actor_id or v_order.dispute_status = 'open'
      or v_order.fulfillment_status not in ('processing', 'shipped') then return null; end if;
    update public.jovan_payment_orders
       set fulfillment_status = 'shipped',
           shipped_at = coalesce(shipped_at, now()),
           auto_release_at = coalesce(auto_release_at, now() + interval '7 days'),
           updated_at = now()
     where id = p_order_id;
  elsif p_action = 'deliver' then
    if v_order.customer_id <> p_actor_id or v_order.dispute_status = 'open'
      or v_order.fulfillment_status not in ('processing', 'shipped', 'delivered')
      or v_order.payout_status in ('processing', 'paid') then return null; end if;
    update public.jovan_payment_orders
       set fulfillment_status = 'delivered',
           auto_release_at = now(),
           updated_at = now()
     where id = p_order_id;
  elsif p_action in ('delivery', 'refund') then
    if v_order.customer_id <> p_actor_id or v_order.dispute_status = 'open'
      or v_order.payout_status in ('processing', 'paid')
      or length(trim(coalesce(p_reason, ''))) < 10
      or length(p_reason) > 1000 then return null; end if;
    insert into public.jovan_payment_disputes (
      order_id, customer_id, vendor_id, kind, reason
    ) values (
      v_order.id, v_order.customer_id, v_order.vendor_id, p_action, trim(p_reason)
    ) returning * into v_dispute;
    update public.jovan_payment_orders
       set dispute_status = 'open',
           dispute_reason = trim(p_reason),
           fulfillment_status = 'disputed',
           payout_status = 'blocked',
           updated_at = now()
     where id = p_order_id;
    return to_jsonb(v_dispute);
  else
    raise exception 'Unsupported fulfillment action';
  end if;

  return jsonb_build_object('id', p_order_id, 'action', p_action);
end;
$$;

create or replace function public.jovan_begin_payment_refund(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.jovan_payment_orders%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Service role required'; end if;
  select * into v_order from public.jovan_payment_orders where id = p_order_id for update;
  if not found or v_order.payment_status <> 'paid'
    or v_order.payout_status in ('processing', 'paid') then return false; end if;
  update public.jovan_payment_orders
     set payment_status = 'refund_pending',
         payout_status = 'blocked',
         updated_at = now()
   where id = p_order_id;
  return true;
end;
$$;

revoke all on function public.jovan_create_payment_order(uuid, text, uuid, text, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.jovan_mark_payment_order_paid(text, text, bigint, bigint) from public, anon, authenticated;
revoke all on function public.jovan_fail_payment_order(text) from public, anon, authenticated;
revoke all on function public.jovan_report_vendor_external_payment(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.jovan_confirm_vendor_external_payment(uuid, uuid) from public, anon, authenticated;
revoke all on function public.jovan_reject_vendor_external_payment(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.jovan_prepare_vendor_payout(uuid) from public, anon, authenticated;
revoke all on function public.jovan_update_payment_fulfillment(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.jovan_begin_payment_refund(uuid) from public, anon, authenticated;
revoke all on function public.jovan_vendor_payment_summary(uuid) from public, anon, authenticated;
grant execute on function public.jovan_create_payment_order(uuid, text, uuid, text, text, text, text, text, jsonb) to service_role;
grant execute on function public.jovan_mark_payment_order_paid(text, text, bigint, bigint) to service_role;
grant execute on function public.jovan_fail_payment_order(text) to service_role;
grant execute on function public.jovan_report_vendor_external_payment(uuid, uuid, text) to service_role;
grant execute on function public.jovan_confirm_vendor_external_payment(uuid, uuid) to service_role;
grant execute on function public.jovan_reject_vendor_external_payment(uuid, uuid, text) to service_role;
grant execute on function public.jovan_prepare_vendor_payout(uuid) to service_role;
grant execute on function public.jovan_update_payment_fulfillment(uuid, uuid, text, text) to service_role;
grant execute on function public.jovan_begin_payment_refund(uuid) to service_role;
grant execute on function public.jovan_vendor_payment_summary(uuid) to service_role;

create or replace function public.jovan_set_initial_auth_role()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  requested_role text;
begin
  requested_role := new.raw_user_meta_data ->> 'role';
  if requested_role in ('vendor', 'customer') then
    new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb)
      || jsonb_build_object('role', requested_role);
  end if;
  return new;
end;
$$;

drop trigger if exists jovan_set_initial_auth_role on auth.users;
create trigger jovan_set_initial_auth_role
  before insert on auth.users
  for each row execute function public.jovan_set_initial_auth_role();

update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
     || jsonb_build_object('role', raw_user_meta_data ->> 'role')
 where raw_user_meta_data ->> 'role' in ('vendor', 'customer')
   and raw_app_meta_data ->> 'role' is distinct from raw_user_meta_data ->> 'role';
