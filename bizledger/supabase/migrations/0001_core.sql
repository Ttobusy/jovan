-- ============================================================================
-- BizLedger · 0001 core: profiles, businesses, members, roles, audit
-- Multi-tenancy: every business-scoped table carries business_id and is
-- protected by RLS policies that check membership in business_members.
-- ============================================================================

-- gen_random_uuid() is built in to Postgres 13+, no extension required.

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  email         text,
  full_name     text,
  avatar_url    text,
  is_super_admin boolean not null default false,
  phone         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- businesses (the tenant)
-- ---------------------------------------------------------------------------
create table if not exists public.businesses (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references public.profiles(id) on delete restrict,
  name            text not null check (char_length(name) between 1 and 120),
  slug            text not null unique,
  template        text not null default 'retail'
                    check (template in ('retail','restaurant','salon','pharmacy','services')),
  currency        text not null default 'NGN',
  currency_symbol text not null default '₦',
  tax_rate        numeric(6,3) not null default 0 check (tax_rate between 0 and 100),
  logo_url        text,
  brand_color     text not null default '#0B2545',
  receipt_footer  text,
  -- module toggles + dashboard card order, e.g. {"modules":{"expenses":true},"cards":["sales","profit"]}
  modules         jsonb not null default '{}'::jsonb,
  dashboard_cards jsonb not null default '[]'::jsonb,
  custom_fields   jsonb not null default '{}'::jsonb,
  status          text not null default 'trial'
                    check (status in ('trial','active','past_due','suspended')),
  trial_ends_at   timestamptz,
  settings        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists businesses_owner_idx on public.businesses(owner_id);

-- ---------------------------------------------------------------------------
-- business_members (the role assignment)
-- ---------------------------------------------------------------------------
create table if not exists public.business_members (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  role        text not null check (role in ('owner','manager','sales')),
  invited_by  uuid references public.profiles(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (business_id, user_id)
);

create index if not exists business_members_user_idx on public.business_members(user_id);

-- ---------------------------------------------------------------------------
-- audit_logs (edits/deletions are logged; records are voided, never erased)
-- ---------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id          bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  table_name  text not null,
  record_id   text,
  action      text not null check (action in ('insert','update','void','restore','delete','login','billing')),
  changes     jsonb not null default '{}'::jsonb,
  actor_id    uuid references public.profiles(id),
  created_at  timestamptz not null default now()
);

create index if not exists audit_logs_business_idx
  on public.audit_logs(business_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists businesses_touch on public.businesses;
create trigger businesses_touch before update on public.businesses
  for each row execute function public.touch_updated_at();

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists members_touch on public.business_members;
create trigger members_touch before update on public.business_members
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Global helpers (all SECURITY DEFINER so they work inside RLS policies and
-- so they can be called from anywhere without leaking another tenant's data)
-- ---------------------------------------------------------------------------
create or replace function public.business_role(p_business_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select m.role
  from public.business_members m
  where m.business_id = p_business_id
    and m.user_id = auth.uid()
$$;

create or replace function public.is_business_member(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.business_members m
    where m.business_id = p_business_id and m.user_id = auth.uid()
  )
$$;

-- owner > manager > sales
create or replace function public.has_min_role(p_business_id uuid, p_min text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (array_position(array['sales','manager','owner'], public.business_role(p_business_id))
     >= array_position(array['sales','manager','owner'], p_min)),
    false
  )
$$;

create or replace function public.business_can_write(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_business_member(p_business_id)
    and coalesce((select b.status <> 'suspended' from public.businesses b where b.id = p_business_id), false)
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select p.is_super_admin from public.profiles p where p.id = auth.uid()), false)
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profiles       enable row level security;
alter table public.businesses     enable row level security;
alter table public.business_members enable row level security;
alter table public.audit_logs     enable row level security;

-- profiles: you can read your own, plus profiles of people sharing a business
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select
  using (
    id = auth.uid()
    or public.is_super_admin()
    or exists (
      select 1
      from public.business_members me
      join public.business_members them on them.business_id = me.business_id
      where me.user_id = auth.uid() and them.user_id = profiles.id
    )
  );

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert
  with check (id = auth.uid());

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid() and is_super_admin = public.is_super_admin());

-- businesses: members can read; only super-admins or the owner can change them
drop policy if exists businesses_select on public.businesses;
create policy businesses_select on public.businesses for select
  using (public.is_business_member(id) or public.is_super_admin());

-- Direct inserts are allowed only for your own brand new business; the app
-- always goes through create_business() which also creates the membership,
-- the subscription and the template seed data in one transaction.
drop policy if exists businesses_insert on public.businesses;
create policy businesses_insert on public.businesses for insert
  with check (owner_id = auth.uid() and status in ('trial','active'));

drop policy if exists businesses_update on public.businesses;
create policy businesses_update on public.businesses for update
  using (public.is_business_member(id) and public.business_role(id) = 'owner')
  with check (public.is_business_member(id) and public.business_role(id) = 'owner');

drop policy if exists businesses_delete on public.businesses;
create policy businesses_delete on public.businesses for delete
  using (owner_id = auth.uid() and public.is_super_admin());

-- members: every member sees the roster; only owners manage it
drop policy if exists members_select on public.business_members;
create policy members_select on public.business_members for select
  using (public.is_business_member(business_id) or public.is_super_admin());

drop policy if exists members_insert on public.business_members;
create policy members_insert on public.business_members for insert
  with check (
    public.is_super_admin()
    or (public.has_min_role(business_id, 'owner') and user_id <> auth.uid())
  );

drop policy if exists members_update on public.business_members;
create policy members_update on public.business_members for update
  using (public.is_business_member(business_id) and public.business_role(business_id) = 'owner')
  with check (public.is_business_member(business_id) and public.business_role(business_id) = 'owner');

drop policy if exists members_delete on public.business_members;
create policy members_delete on public.business_members for delete
  using (
    public.is_super_admin()
    or (public.business_role(business_id) = 'owner' and user_id <> auth.uid())
  );

-- audit: read-only for members, written by the app (service role)
drop policy if exists audit_select on public.audit_logs;
create policy audit_select on public.audit_logs for select
  using (public.has_min_role(business_id, 'manager') or public.is_super_admin());

drop policy if exists audit_insert on public.audit_logs;
create policy audit_insert on public.audit_logs for insert
  with check (public.is_business_member(business_id));
