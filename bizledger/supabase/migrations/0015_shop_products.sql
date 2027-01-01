-- Products from a connected shop (JOVAN, a website, a till) appear here as they are
-- listed there: name, photo, price, description, category and stock. The shop decides
-- those. The cost price, product code, unit and low-stock alert belong here.
-- Nothing changes for products that were added in BizLedger.

-- A business can connect as many as it likes. Two of them may both have an order
-- 1001 or a product 1, so a number belongs to the connection that sent it. The
-- connection goes by its name, so a new key with the same name carries on where
-- the old one stopped. JOVAN's numbers and long random ids are never reused.
create or replace function public.shop_scope(p_id text, p_name text)
returns text language sql immutable set search_path = public as $$
  select case when p_id like 'jovan:%' or p_id ~* '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
    then '' else lower(trim(coalesce(p_name, ''))) end
$$;
revoke all on function public.shop_scope(text, text) from public, anon, authenticated;

-- Records already here get their connection's name in front, the same as new ones.
update public.integration_events e set external_id = public.shop_scope(e.external_id, k.name) || '/' || e.external_id
  from public.api_keys k
 where k.id = e.api_key_id and public.shop_scope(e.external_id, k.name) <> ''
   and not starts_with(e.external_id, public.shop_scope(e.external_id, k.name) || '/');

alter table public.products
  add column if not exists source_id        text,
  add column if not exists source_scope     text,
  add column if not exists source_name      text,
  add column if not exists source_key_id    uuid references public.api_keys(id) on delete set null,
  add column if not exists source_version   bigint,
  add column if not exists image_url        text,
  add column if not exists description      text,
  add column if not exists compare_at_price numeric(16,2);
create unique index if not exists products_source_idx on public.products(business_id, source_scope, source_id) where source_id is not null;
create index if not exists products_source_key_idx on public.products(source_key_id) where source_key_id is not null;
-- Columns are granted one by one so that cost prices stay hidden (0002).
grant select (source_id, source_name, source_key_id, source_version, image_url, description, compare_at_price) on public.products to authenticated;

-- While a product is connected, only the shop changes its listing and stock.
create or replace function public.keep_shop_listing()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.source_key_id is null or new.source_key_id is distinct from old.source_key_id
     or coalesce(current_setting('bizledger.from_shop', true), '') = 'on' then
    return new;
  end if;
  if (new.name, new.type, new.selling_price, new.track_stock, new.is_active)
     is distinct from (old.name, old.type, old.selling_price, old.track_stock, old.is_active) then
    raise exception 'This product comes from %. Change it there and it changes here.', coalesce(old.source_name, 'a connected shop');
  end if;
  new.stock_qty := old.stock_qty;
  return new;
end $$;
drop trigger if exists products_keep_shop_listing on public.products;
create trigger products_keep_shop_listing before update on public.products
  for each row execute function public.keep_shop_listing();

-- The connected JOVAN store itself. The secret is shared only with the shop's server:
-- it signs a pass that lets the owner run the store from here. Nobody can read it.
create table if not exists public.shop_stores (
  business_id  uuid primary key references public.businesses(id) on delete cascade,
  key_id       uuid not null references public.api_keys(id) on delete cascade,
  store_id     text not null check (store_id ~ '^[A-Za-z0-9-]{1,64}$'),
  name         text not null,
  secret       text not null check (char_length(secret) between 40 and 200),
  connected_at timestamptz not null default now()
);
create index if not exists shop_stores_key_idx on public.shop_stores(key_id);
alter table public.shop_stores enable row level security;
revoke all on public.shop_stores from public, anon, authenticated;
grant select (business_id, key_id, name, connected_at) on public.shop_stores to authenticated;
drop policy if exists shop_stores_owner on public.shop_stores;
create policy shop_stores_owner on public.shop_stores for select to authenticated
  using (public.has_min_role(business_id, 'owner'));

create or replace function public.api_store(p_key_hash text, p_store jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_key public.api_keys%rowtype;
begin
  select * into v_key from public.api_keys where key_hash = p_key_hash and revoked_at is null;
  if not found then raise exception 'invalid api key' using errcode = '28000'; end if;
  insert into public.shop_stores (business_id, key_id, store_id, name, secret)
  values (v_key.business_id, v_key.id, p_store->>'id', left(trim(p_store->>'name'), 120), p_store->>'secret')
  on conflict (business_id) do update set key_id = excluded.key_id, store_id = excluded.store_id,
    name = excluded.name, secret = excluded.secret, connected_at = now();
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.api_store(text, jsonb) from public;
grant execute on function public.api_store(text, jsonb) to anon, authenticated;

-- A pass the shop accepts once, within a minute. Owners only.
create or replace function public.shop_ticket(p_business_id uuid)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_store public.shop_stores%rowtype;
  v_body text;
begin
  if not public.has_min_role(p_business_id, 'owner') then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_store from public.shop_stores where business_id = p_business_id;
  if not found then return null; end if;
  v_body := v_store.store_id || '.' || (floor(extract(epoch from now()))::bigint + 60) || '.' || replace(gen_random_uuid()::text, '-', '');
  return v_body || '.' || encode(sha256(convert_to(v_store.secret || encode(sha256(convert_to(v_store.secret || v_body, 'UTF8')), 'hex'), 'UTF8')), 'hex');
end $$;
revoke all on function public.shop_ticket(uuid) from public, anon;
grant execute on function public.shop_ticket(uuid) to authenticated;

-- Turning a key off hands its products back, to be edited here.
create or replace function public.release_shop_products()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.products set source_key_id = null where source_key_id = new.id;
  delete from public.shop_stores where key_id = new.id;
  return null;
end $$;
revoke all on function public.release_shop_products() from public, anon, authenticated;
drop trigger if exists api_keys_release_products on public.api_keys;
create trigger api_keys_release_products after update of revoked_at on public.api_keys
  for each row when (new.revoked_at is not null and old.revoked_at is null)
  execute function public.release_shop_products();

-- Takes a list of products from a shop. Each carries a version, so a late
-- message never undoes a newer one, and one bad product does not stop the rest.
create or replace function public.api_products(p_key_hash text, p_items jsonb, p_disconnect boolean default false)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_key public.api_keys%rowtype;
  v_item jsonb;
  v_row public.products%rowtype;
  v_id uuid;
  v_sid text;
  v_name text;
  v_cat uuid;
  v_catname text;
  v_image text;
  v_service boolean;
  v_counted boolean;
  v_scope text;
  v_stock numeric(16,3);
  v_old numeric(16,3);
  v_out jsonb := '[]'::jsonb;
begin
  select * into v_key from public.api_keys where key_hash = p_key_hash and revoked_at is null;
  if not found then raise exception 'invalid api key' using errcode = '28000'; end if;
  perform set_config('request.jwt.claim.sub', v_key.created_by::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_key.created_by, 'role', 'authenticated')::text, true);

  if p_disconnect then
    update public.products set source_key_id = null where source_key_id = v_key.id;
    delete from public.shop_stores where key_id = v_key.id;
    return jsonb_build_object('disconnected', true);
  end if;
  if not public.business_can_write(v_key.business_id) or not public.has_min_role(v_key.business_id, 'manager') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'items must be a list'; end if;
  if jsonb_array_length(p_items) > 100 then raise exception 'send up to 100 products at a time'; end if;

  perform set_config('bizledger.from_shop', 'on', true);
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_sid := left(v_item->>'id', 100);
    begin
      if coalesce(v_sid, '') = '' then raise exception 'each product needs an id'; end if;
      v_scope := public.shop_scope(v_sid, v_key.name);
      select * into v_row from public.products
       where business_id = v_key.business_id and source_scope = v_scope and source_id = v_sid for update;
      v_id := v_row.id;

      if v_id is not null and v_row.source_key_id = v_key.id and v_row.source_version > (v_item->>'version')::bigint then
        null; -- something newer is already here
      elsif coalesce((v_item->>'deleted')::boolean, false) then
        -- Kept in the archive: past sales still point to it.
        update public.products set is_active = false, source_key_id = null where id = v_id;
      elsif v_id is not null or coalesce((v_item->>'listed')::boolean, true) then
        v_name := left(trim(v_item->>'name'), 160);
        if coalesce(v_name, '') = '' then raise exception 'each product needs a name'; end if;
        if v_item->>'price' is null then raise exception 'each product needs a price'; end if;
        v_service := coalesce(v_item->>'type', 'product') = 'service';
        -- A shop that sends no stock number does not count stock.
        v_counted := not v_service and v_item->>'stock' is not null;
        v_stock := case when v_counted then (v_item->>'stock')::numeric else 0 end;
        v_image := v_item->>'image';
        if v_image !~ '^https://' or char_length(v_image) > 1000 then v_image := null; end if;

        v_cat := null;
        v_catname := left(trim(v_item->>'category'), 80);
        if coalesce(v_catname, '') <> '' then
          select id into v_cat from public.categories
           where business_id = v_key.business_id and kind = 'product' and lower(name) = lower(v_catname) limit 1;
          if v_cat is null then
            insert into public.categories (business_id, name, kind) values (v_key.business_id, v_catname, 'product')
            on conflict (business_id, kind, name) do update set name = excluded.name returning id into v_cat;
          end if;
        end if;

        -- Already typed in here under the same name: join them, so it is not listed twice.
        if v_id is null then
          select (array_agg(p.id))[1] into v_id from public.products p
           where p.business_id = v_key.business_id and p.is_active and p.source_id is null
             and lower(trim(p.name)) = lower(v_name)
          having count(*) = 1;
        end if;

        if v_id is null then
          insert into public.products (business_id, name, type, category_id, selling_price, compare_at_price,
            track_stock, stock_qty, image_url, description, source_id, source_scope, source_name, source_key_id, source_version, created_by)
          values (v_key.business_id, v_name, case when v_service then 'service' else 'product' end, v_cat,
            round((v_item->>'price')::numeric, 2), (v_item->>'old_price')::numeric, v_counted, v_stock,
            v_image, left(v_item->>'description', 4000), v_sid, v_scope, v_key.name, v_key.id, (v_item->>'version')::bigint, v_key.created_by)
          returning id into v_id;
          if v_stock > 0 then
            insert into public.inventory_movements (business_id, product_id, kind, qty_delta, unit_cost, note, created_by)
            values (v_key.business_id, v_id, 'opening', v_stock, 0, 'Stock on ' || v_key.name, v_key.created_by);
          end if;
        else
          select stock_qty into v_old from public.products where id = v_id;
          if v_row.id is null and v_counted and v_old <> v_stock then
            insert into public.inventory_movements (business_id, product_id, kind, qty_delta, unit_cost, note, created_by)
            select v_key.business_id, v_id, 'adjustment', v_stock - v_old, cost_price, 'Set to match ' || v_key.name, v_key.created_by
              from public.products where id = v_id;
          end if;
          update public.products set
            name = v_name, type = case when v_service then 'service' else 'product' end,
            category_id = coalesce(v_cat, category_id), selling_price = round((v_item->>'price')::numeric, 2),
            compare_at_price = (v_item->>'old_price')::numeric, track_stock = v_counted, stock_qty = v_stock,
            is_active = coalesce((v_item->>'listed')::boolean, true), image_url = v_image,
            description = left(v_item->>'description', 4000), source_id = v_sid, source_scope = v_scope,
            source_name = v_key.name, source_key_id = v_key.id,
            source_version = (v_item->>'version')::bigint
          where id = v_id;
        end if;
      end if;
      v_out := v_out || jsonb_build_object('id', v_sid, 'ok', true);
    exception when others then
      v_out := v_out || jsonb_build_object('id', v_sid, 'error',
        case when sqlstate = 'P0001' then sqlerrm else 'A value is missing or in the wrong format.' end);
    end;
  end loop;
  perform set_config('bizledger.from_shop', '', true);
  update public.api_keys set last_used_at = now() where id = v_key.id;
  return jsonb_build_object('results', v_out);
end;
$$;
revoke all on function public.api_products(text, jsonb, boolean) from public;
grant execute on function public.api_products(text, jsonb, boolean) to anon, authenticated;

-- Orders name the product they are for, so a sale finds it even after a rename.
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
  v_qty numeric(16,3);
  v_gross numeric(16,2) := 0;
  v_discount numeric(16,2);
  v_revenue numeric(16,2);
  v_inclusive boolean := coalesce((p_payload->>'prices_include_tax')::boolean, false);
  v_match boolean := coalesce((p_payload->>'match_names')::boolean, false);
  v_ref uuid;
  v_ext text;
begin
  select * into v_key from public.api_keys where key_hash = p_key_hash and revoked_at is null;
  if not found then raise exception 'invalid api key' using errcode = '28000'; end if;
  if coalesce(trim(p_external_id), '') = '' then raise exception 'external_id is required'; end if;
  v_ext := public.shop_scope(p_external_id, v_key.name);
  v_ext := case when v_ext = '' then '' else v_ext || '/' end || left(p_external_id, 200);

  insert into public.integration_events (business_id, api_key_id, kind, external_id)
  values (v_key.business_id, v_key.id, p_kind, v_ext)
  on conflict (business_id, kind, external_id) do nothing
  returning id into v_event;
  if v_event is null then
    select result into v_out from public.integration_events
     where business_id = v_key.business_id and kind = p_kind and external_id = v_ext;
    return coalesce(v_out, '{}'::jsonb) || '{"duplicate": true}'::jsonb;
  end if;

  perform set_config('request.jwt.claim.sub', v_key.created_by::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_key.created_by, 'role', 'authenticated')::text, true);

  if p_kind = 'sale' then
    select coalesce(tax_rate, 0) into v_tax from public.businesses where id = v_key.business_id;
    for v_item in select * from jsonb_array_elements(coalesce(p_payload->'items', '[]'::jsonb)) loop
      v_pid := null; v_pname := v_item->>'name'; v_price := (v_item->>'unit_price')::numeric;
      v_qty := coalesce((v_item->>'qty')::numeric, 1);
      if coalesce(v_item->>'source_id', '') <> '' then
        select id into v_pid from public.products
         where business_id = v_key.business_id and source_id = v_item->>'source_id'
           and source_scope = public.shop_scope(v_item->>'source_id', v_key.name) for update;
      end if;
      if v_pid is not null then
        if coalesce(v_pname, '') = '' then raise exception 'each item needs a name'; end if;
        -- The shop took these off its own stock when the order was placed, and
        -- that number is already here. Put them back so the sale takes them once.
        perform set_config('bizledger.from_shop', 'on', true);
        update public.products set stock_qty = stock_qty + v_qty
         where id = v_pid and track_stock and (source_key_id is not null or stock_qty < v_qty);
      elsif coalesce(v_item->>'sku', '') <> '' then
        select id, name, coalesce(v_price, selling_price) into v_pid, v_pname, v_price from public.products
         where business_id = v_key.business_id and lower(sku) = lower(v_item->>'sku') and is_active limit 1;
        if v_pid is null then raise exception 'no product has the sku %', v_item->>'sku'; end if;
      elsif coalesce(v_pname, '') = '' then
        raise exception 'each item needs a sku or a name';
      elsif v_match then
        -- One clear match with enough stock, or none: a sale that already
        -- happened is never refused because the stock count here is behind.
        select (array_agg(p.id))[1] into v_pid from public.products p
         where p.business_id = v_key.business_id and p.is_active
           and lower(trim(p.name)) = lower(trim(v_pname))
        having count(*) = 1 and bool_and(not p.track_stock or p.stock_qty >= v_qty);
        if v_items @> jsonb_build_array(jsonb_build_object('product_id', v_pid)) then v_pid := null; end if;
      end if;
      if v_price is null then raise exception 'items without a sku need a unit_price'; end if;
      if v_price < 0 then raise exception 'unit_price cannot be negative'; end if;
      v_gross := v_gross + round(v_qty * v_price, 2);
      -- Rounded up, so the kobo left over comes off as discount below.
      if v_inclusive then v_price := ceil(v_price / (1 + v_tax / 100.0) * 100) / 100; end if;
      v_items := v_items || jsonb_build_object('product_id', v_pid, 'name', left(v_pname, 160),
        'qty', v_qty, 'unit_price', v_price);
      v_total := v_total + round(v_qty * v_price, 2);
    end loop;
    v_discount := round(coalesce((p_payload->>'discount')::numeric, 0), 2);
    if v_discount < 0 then raise exception 'discount cannot be negative'; end if;
    v_gross := v_gross - v_discount;
    if v_gross < 0 then raise exception 'discount cannot exceed the sale amount'; end if;
    v_revenue := case when v_inclusive then round(v_gross / (1 + v_tax / 100.0), 2) else v_gross end;
    v_discount := v_total - v_revenue;
    v_total := v_revenue + round(v_revenue * v_tax / 100.0, 2);
    v_paid := (p_payload->>'paid')::numeric;
    if v_paid is null or v_paid > v_total or (v_inclusive and v_paid >= v_gross) then v_paid := v_total; end if;
    v_out := public.record_sale(
      p_business_id => v_key.business_id, p_items => v_items,
      p_order_discount => v_discount,
      p_customer_name => nullif(left(p_payload->>'customer_name', 160), ''),
      p_sold_at => coalesce((p_payload->>'sold_at')::timestamptz, now()),
      p_notes => 'From ' || v_key.name || coalesce(' · ' || nullif(left(p_payload->>'reference', 80), ''), ''),
      p_payments => case when v_paid > 0 then jsonb_build_array(jsonb_build_object(
        'amount', v_paid, 'method_name', coalesce(p_payload->>'method', p_payload->>'payment_method', 'Online'), 'method_kind', 'other',
        'paid_at', coalesce((p_payload->>'sold_at')::timestamptz, now()))) else '[]'::jsonb end);
    perform set_config('bizledger.from_shop', '', true);
    v_out := v_out - 'cost_total' - 'gross_profit';
  elsif p_kind = 'expense' then
    select id into v_cat from public.categories
     where business_id = v_key.business_id and kind = 'expense' and lower(name) = lower(p_payload->>'category') limit 1;
    v_out := public.record_expense(
      p_business_id => v_key.business_id, p_amount => round((p_payload->>'amount')::numeric, 2), p_category_id => v_cat,
      p_description => left(coalesce(p_payload->>'description', 'From ' || v_key.name), 300),
      p_spent_at => coalesce((p_payload->>'spent_at')::timestamptz, now()));
  elsif p_kind in ('cancel_sale', 'cancel_expense') then
    -- Only records that arrived through a connection can be cancelled by one.
    select coalesce(result->>'sale_id', result->>'id')::uuid into v_ref from public.integration_events
     where business_id = v_key.business_id and kind = replace(p_kind, 'cancel_', '')
       and external_id = v_ext and api_key_id is not null;
    if v_ref is null then raise exception 'nothing has been recorded with that external_id'; end if;
    if p_kind = 'cancel_sale' then
      v_out := public.void_sale(v_key.business_id, v_ref, left(coalesce(p_payload->>'reason', 'Cancelled by ' || v_key.name), 300));
    elsif exists (select 1 from public.expenses where id = v_ref and status = 'recorded') then
      v_out := public.void_expense(v_key.business_id, v_ref, left(coalesce(p_payload->>'reason', 'Cancelled by ' || v_key.name), 300));
    else
      v_out := jsonb_build_object('id', v_ref, 'status', 'void');
    end if;
  else
    raise exception 'unknown record type';
  end if;

  update public.integration_events set result = v_out where id = v_event;
  update public.api_keys set last_used_at = now() where id = v_key.id;
  return v_out;
end;
$$;
