create table if not exists public.jovan_login_email_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  code_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists jovan_login_email_challenges_user_created_idx
  on public.jovan_login_email_challenges (user_id, created_at desc);

create index if not exists jovan_login_email_challenges_session_idx
  on public.jovan_login_email_challenges (session_id, created_at desc);

create table if not exists public.jovan_login_verified_sessions (
  session_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  verified_until timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.jovan_login_email_challenges enable row level security;
alter table public.jovan_login_verified_sessions enable row level security;
revoke all on public.jovan_login_email_challenges from anon, authenticated;
revoke all on public.jovan_login_verified_sessions from anon, authenticated;
grant all on public.jovan_login_email_challenges to service_role;
grant all on public.jovan_login_verified_sessions to service_role;

create or replace function public.jovan_email_login_verified()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.jovan_login_verified_sessions s
    where s.user_id = (select auth.uid())
      and s.session_id::text = (select auth.jwt() ->> 'session_id')
      and s.verified_until > now()
  );
$$;

revoke all on function public.jovan_email_login_verified() from public;
grant execute on function public.jovan_email_login_verified() to authenticated;

drop policy if exists "JOVAN email verification required for store inserts" on public.jovan_public_stores;
create policy "JOVAN email verification required for store inserts"
  on public.jovan_public_stores as restrictive for insert
  to authenticated
  with check (public.jovan_email_login_verified());

drop policy if exists "JOVAN email verification required for store updates" on public.jovan_public_stores;
create policy "JOVAN email verification required for store updates"
  on public.jovan_public_stores as restrictive for update
  to authenticated
  using (public.jovan_email_login_verified())
  with check (public.jovan_email_login_verified());

drop policy if exists "JOVAN email verification required for payment reads" on public.jovan_store_payment_details;
create policy "JOVAN email verification required for payment reads"
  on public.jovan_store_payment_details as restrictive for select
  to authenticated
  using (public.jovan_email_login_verified());

drop policy if exists "JOVAN email verification required for payment inserts" on public.jovan_store_payment_details;
create policy "JOVAN email verification required for payment inserts"
  on public.jovan_store_payment_details as restrictive for insert
  to authenticated
  with check (public.jovan_email_login_verified());

drop policy if exists "JOVAN email verification required for payment updates" on public.jovan_store_payment_details;
create policy "JOVAN email verification required for payment updates"
  on public.jovan_store_payment_details as restrictive for update
  to authenticated
  using (public.jovan_email_login_verified())
  with check (public.jovan_email_login_verified());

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
    execute 'drop policy if exists "JOVAN email verification required for order access" on public.orders';
    execute 'create policy "JOVAN email verification required for order access" on public.orders as restrictive for all to authenticated using (public.jovan_email_login_verified()) with check (public.jovan_email_login_verified())';
  end if;
end
$$;
