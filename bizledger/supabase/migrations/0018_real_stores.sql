-- ============================================================================
-- BizLedger · 0018 only real JOVAN stores count
-- A connected store makes BizLedger free, so nobody may register one by
-- themselves. The server asks JOVAN first, and asks again about once a day.
-- ============================================================================

alter table public.shop_stores add column if not exists checked_at timestamptz not null default now();
-- Stores connected before this are asked about at the next visit.
update public.shop_stores set checked_at = now() - interval '30 days';

create or replace function public.api_store(p_key_hash text, p_store jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_key public.api_keys%rowtype;
begin
  select * into v_key from public.api_keys where key_hash = p_key_hash and revoked_at is null;
  if not found then raise exception 'invalid api key' using errcode = '28000'; end if;
  -- One store covers one business: the last one it was connected to.
  delete from public.shop_stores where store_id = p_store->>'id' and business_id <> v_key.business_id;
  insert into public.shop_stores (business_id, key_id, store_id, name, secret)
  values (v_key.business_id, v_key.id, p_store->>'id', left(trim(p_store->>'name'), 120), p_store->>'secret')
  on conflict (business_id) do update set key_id = excluded.key_id, store_id = excluded.store_id,
    name = excluded.name, secret = excluded.secret, connected_at = now(), checked_at = now();
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.api_store(text, jsonb) from public, anon, authenticated;
grant execute on function public.api_store(text, jsonb) to service_role;

-- Hands over a store that is due to be asked about, to one caller at a time.
create or replace function public.store_to_check(p_business_id uuid)
returns jsonb
language sql security definer set search_path = public
as $$
  update public.shop_stores s set checked_at = now()
    from public.api_keys k
   where s.business_id = p_business_id and k.id = s.key_id and s.checked_at < now() - interval '1 day'
  returning jsonb_build_object('store_id', s.store_id, 'key_id', s.key_id, 'key_hash', k.key_hash)
$$;
revoke all on function public.store_to_check(uuid) from public, anon, authenticated;
grant execute on function public.store_to_check(uuid) to service_role;

-- JOVAN said the store is gone or uses another key. The products stay, to be edited here.
create or replace function public.store_gone(p_business_id uuid, p_key_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  delete from public.shop_stores where business_id = p_business_id and key_id = p_key_id;
  if found then update public.products set source_key_id = null where source_key_id = p_key_id; end if;
end $$;
revoke all on function public.store_gone(uuid, uuid) from public, anon, authenticated;
grant execute on function public.store_gone(uuid, uuid) to service_role;
