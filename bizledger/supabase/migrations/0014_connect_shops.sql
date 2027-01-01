-- For shops that send their orders here, such as JOVAN: cancel a refunded order,
-- take an order discount, accept prices that already include tax, and match a
-- product by its name. Requests written for the earlier version work as before.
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
begin
  select * into v_key from public.api_keys where key_hash = p_key_hash and revoked_at is null;
  if not found then raise exception 'invalid api key' using errcode = '28000'; end if;
  if coalesce(trim(p_external_id), '') = '' then raise exception 'external_id is required'; end if;

  insert into public.integration_events (business_id, api_key_id, kind, external_id)
  values (v_key.business_id, v_key.id, p_kind, left(p_external_id, 200))
  on conflict (business_id, kind, external_id) do nothing
  returning id into v_event;
  if v_event is null then
    select result into v_out from public.integration_events
     where business_id = v_key.business_id and kind = p_kind and external_id = left(p_external_id, 200);
    return coalesce(v_out, '{}'::jsonb) || '{"duplicate": true}'::jsonb;
  end if;

  perform set_config('request.jwt.claim.sub', v_key.created_by::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_key.created_by, 'role', 'authenticated')::text, true);

  if p_kind = 'sale' then
    select coalesce(tax_rate, 0) into v_tax from public.businesses where id = v_key.business_id;
    for v_item in select * from jsonb_array_elements(coalesce(p_payload->'items', '[]'::jsonb)) loop
      v_pid := null; v_pname := v_item->>'name'; v_price := (v_item->>'unit_price')::numeric;
      v_qty := coalesce((v_item->>'qty')::numeric, 1);
      if coalesce(v_item->>'sku', '') <> '' then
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
       and external_id = left(p_external_id, 200) and api_key_id is not null;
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

-- Lets another app check a key, and show whose books it opens, before saving it.
create or replace function public.api_check(p_key_hash text)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_name text;
begin
  select b.name into v_name from public.api_keys k join public.businesses b on b.id = k.business_id
   where k.key_hash = p_key_hash and k.revoked_at is null;
  if not found then raise exception 'invalid api key' using errcode = '28000'; end if;
  return jsonb_build_object('business', v_name);
end;
$$;

revoke all on function public.api_ingest(text, text, text, jsonb) from public;
grant execute on function public.api_ingest(text, text, text, jsonb) to anon, authenticated;
revoke all on function public.api_check(text) from public;
grant execute on function public.api_check(text) to anon, authenticated;
