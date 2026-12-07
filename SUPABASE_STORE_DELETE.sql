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
