alter table public.jovan_store_payment_details enable row level security;
revoke select on public.jovan_store_payment_details from public, anon;
grant select on public.jovan_store_payment_details to authenticated;

do $$
declare
  policy_record record;
begin
  for policy_record in
    select policyname
      from pg_policies
     where schemaname = 'public'
       and tablename = 'jovan_store_payment_details'
       and cmd in ('SELECT', 'ALL')
  loop
    execute format(
      'drop policy %I on public.jovan_store_payment_details',
      policy_record.policyname
    );
  end loop;
end $$;

create policy "Vendors can view payment details for their own stores"
  on public.jovan_store_payment_details
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

create table if not exists public.jovan_checkout_payment_access (
  access_id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete cascade,
  store_id text not null references public.jovan_public_stores(store_id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists jovan_checkout_payment_access_customer_created_idx
  on public.jovan_checkout_payment_access (customer_id, created_at desc);

alter table public.jovan_checkout_payment_access enable row level security;
revoke all on public.jovan_checkout_payment_access from public, anon, authenticated;
grant select, insert, delete on public.jovan_checkout_payment_access to service_role;

create or replace function public.jovan_record_checkout_payment_access(
  p_customer_id uuid,
  p_store_id text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  request_count integer;
begin
  if p_customer_id is null or p_store_id is null or length(p_store_id) = 0 then
    return false;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_customer_id::text, 782135));

  delete from public.jovan_checkout_payment_access
   where created_at < now() - interval '24 hours';

  select count(*)
    into request_count
    from public.jovan_checkout_payment_access
   where customer_id = p_customer_id
     and created_at >= now() - interval '1 hour';

  if request_count >= 10 then
    return false;
  end if;

  insert into public.jovan_checkout_payment_access (customer_id, store_id)
  values (p_customer_id, p_store_id);

  return true;
end;
$$;

revoke all on function public.jovan_record_checkout_payment_access(uuid, text)
  from public, anon, authenticated;
grant execute on function public.jovan_record_checkout_payment_access(uuid, text)
  to service_role;
