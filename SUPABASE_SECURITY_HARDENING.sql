-- Remove payment and contact secrets from public store JSON, including legacy rows.
create or replace function public.jovan_strip_public_store_secrets()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.store_data := coalesce(new.store_data, '{}'::jsonb) - array[
    'bankName', 'accountName', 'accountNumber', 'vendorEmail',
    'bank_name', 'account_name', 'account_number', 'vendor_email',
    'paymentDetails', 'payment_details', 'bankDetails', 'bank_details',
    'payoutAccount', 'payout_account'
  ];
  return new;
end;
$$;

drop trigger if exists jovan_strip_public_store_secrets on public.jovan_public_stores;
create trigger jovan_strip_public_store_secrets
  before insert or update of store_data on public.jovan_public_stores
  for each row execute function public.jovan_strip_public_store_secrets();

update public.jovan_public_stores
   set store_data = store_data - array[
     'bankName', 'accountName', 'accountNumber', 'vendorEmail',
     'bank_name', 'account_name', 'account_number', 'vendor_email',
     'paymentDetails', 'payment_details', 'bankDetails', 'bank_details',
     'payoutAccount', 'payout_account'
   ]
 where store_data ?| array[
   'bankName', 'accountName', 'accountNumber', 'vendorEmail',
   'bank_name', 'account_name', 'account_number', 'vendor_email',
   'paymentDetails', 'payment_details', 'bankDetails', 'bank_details',
   'payoutAccount', 'payout_account'
 ];

create or replace function public.jovan_email_confirmed()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1
      from auth.users u
     where u.id = auth.uid()
       and u.email is not null
       and u.email_confirmed_at is not null
  );
$$;

revoke all on function public.jovan_email_confirmed() from public, anon;
grant execute on function public.jovan_email_confirmed() to authenticated;

drop policy if exists "JOVAN verified email required for store inserts" on public.jovan_public_stores;
create policy "JOVAN verified email required for store inserts"
  on public.jovan_public_stores as restrictive for insert to authenticated
  with check (public.jovan_email_confirmed());

drop policy if exists "JOVAN verified email required for store updates" on public.jovan_public_stores;
create policy "JOVAN verified email required for store updates"
  on public.jovan_public_stores as restrictive for update to authenticated
  using (public.jovan_email_confirmed())
  with check (public.jovan_email_confirmed());

drop policy if exists "JOVAN verified email required for payment details" on public.jovan_store_payment_details;
create policy "JOVAN verified email required for payment details"
  on public.jovan_store_payment_details as restrictive for all to authenticated
  using (public.jovan_email_confirmed())
  with check (public.jovan_email_confirmed());

drop policy if exists "JOVAN verified email required for store images" on storage.objects;
create policy "JOVAN verified email required for store images"
  on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'jovan-store-images' or public.jovan_email_confirmed())
  with check (bucket_id <> 'jovan-store-images' or public.jovan_email_confirmed());

do $$
begin
  if exists (
    select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relname = 'orders'
       and c.relrowsecurity
  ) then
    execute 'drop policy if exists "JOVAN verified email required for orders" on public.orders';
    execute 'create policy "JOVAN verified email required for orders" on public.orders as restrictive for all to authenticated using (public.jovan_email_confirmed()) with check (public.jovan_email_confirmed())';
  end if;
end
$$;

create or replace function public.jovan_vendor_mfa_satisfied()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'vendor'
    or not exists (
      select 1
        from auth.mfa_factors f
       where f.user_id = auth.uid()
         and f.factor_type = 'totp'
         and f.status = 'verified'
    )
    or coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

revoke all on function public.jovan_vendor_mfa_satisfied() from public, anon;
grant execute on function public.jovan_vendor_mfa_satisfied() to authenticated;

drop policy if exists "JOVAN vendor MFA for store inserts" on public.jovan_public_stores;
create policy "JOVAN vendor MFA for store inserts"
  on public.jovan_public_stores as restrictive for insert to authenticated
  with check (public.jovan_vendor_mfa_satisfied());

drop policy if exists "JOVAN vendor MFA for store updates" on public.jovan_public_stores;
create policy "JOVAN vendor MFA for store updates"
  on public.jovan_public_stores as restrictive for update to authenticated
  using (public.jovan_vendor_mfa_satisfied())
  with check (public.jovan_vendor_mfa_satisfied());

drop policy if exists "JOVAN vendor MFA for payment detail reads" on public.jovan_store_payment_details;
create policy "JOVAN vendor MFA for payment detail reads"
  on public.jovan_store_payment_details as restrictive for select to authenticated
  using (public.jovan_vendor_mfa_satisfied());

drop policy if exists "JOVAN vendor MFA for payment detail writes" on public.jovan_store_payment_details;
create policy "JOVAN vendor MFA for payment detail writes"
  on public.jovan_store_payment_details as restrictive for all to authenticated
  using (public.jovan_vendor_mfa_satisfied())
  with check (public.jovan_vendor_mfa_satisfied());
