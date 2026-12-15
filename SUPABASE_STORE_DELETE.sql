alter table public.jovan_public_stores
  add column if not exists deleted_at timestamptz;

alter table public.jovan_public_stores enable row level security;
grant select, update on public.jovan_public_stores to authenticated;
revoke delete on public.jovan_public_stores from authenticated;

drop policy if exists "Vendors can delete their own JOVAN stores"
  on public.jovan_public_stores;
drop policy if exists "Vendors can update their own JOVAN stores"
  on public.jovan_public_stores;
create policy "Vendors can update their own JOVAN stores"
  on public.jovan_public_stores
  for update
  to authenticated
  using (owner_id = (select auth.uid()) and deleted_at is null)
  with check (owner_id = (select auth.uid()));

drop policy if exists "Vendors can retire their own JOVAN stores"
  on public.jovan_public_stores;
create policy "Vendors can retire their own JOVAN stores"
  on public.jovan_public_stores
  for update
  to authenticated
  using (owner_id = (select auth.uid()) and deleted_at is null)
  with check (owner_id = (select auth.uid()) and deleted_at is not null);

alter table public.jovan_store_payment_details enable row level security;
grant delete on public.jovan_store_payment_details to authenticated;

drop policy if exists "Vendors can delete payment details from retired JOVAN stores"
  on public.jovan_store_payment_details;
create policy "Vendors can delete payment details from retired JOVAN stores"
  on public.jovan_store_payment_details
  for delete
  to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.jovan_public_stores s
      where s.store_id = jovan_store_payment_details.store_id
        and s.owner_id = (select auth.uid())
        and s.deleted_at is not null
    )
  );

create or replace function public.jovan_retire_vendor_store(
  p_store_id text,
  p_vendor_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_store public.jovan_public_stores%rowtype;
  v_unresolved integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role required';
  end if;
  if p_store_id is null or length(p_store_id) < 1 or length(p_store_id) > 120
    or p_vendor_id is null then
    raise exception 'A valid store and vendor are required';
  end if;

  select * into v_store
    from public.jovan_public_stores
   where store_id = p_store_id and owner_id = p_vendor_id
   for update;
  if not found then
    raise exception 'This storefront is unavailable to your account';
  end if;
  if v_store.deleted_at is not null then
    return jsonb_build_object('store_id', p_store_id, 'already_retired', true);
  end if;

  select count(*) into v_unresolved
    from public.jovan_payment_orders
   where store_id = p_store_id
     and vendor_id = p_vendor_id
     and (
       (payment_method = 'jovan_paystack'
         and (payment_status in ('pending', 'refund_pending')
           or dispute_status = 'open'
           or payout_status in ('processing', 'failed')))
       or
       (payment_method <> 'jovan_paystack'
         and payment_status in ('pending', 'refund_pending')
         and vendor_payment_status not in ('vendor_confirmed', 'vendor_rejected'))
     );
  if v_unresolved > 0 then
    raise exception 'Resolve this storefront''s pending payments, payouts, or disputes before deleting it';
  end if;

  update public.jovan_public_stores
     set deleted_at = now(), store_data = '{}'::jsonb, updated_at = now()
   where store_id = p_store_id and owner_id = p_vendor_id and deleted_at is null;
  if not found then
    raise exception 'Could not retire this storefront';
  end if;

  delete from public.jovan_store_payment_details
   where store_id = p_store_id and owner_id = p_vendor_id;

  return jsonb_build_object('store_id', p_store_id, 'already_retired', false);
end;
$$;

revoke all on function public.jovan_retire_vendor_store(text, uuid) from public, anon, authenticated;
grant execute on function public.jovan_retire_vendor_store(text, uuid) to service_role;
