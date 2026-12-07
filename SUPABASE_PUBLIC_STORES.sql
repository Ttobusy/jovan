create table if not exists public.jovan_public_stores (
  store_id text primary key,
  owner_id uuid references auth.users(id) on delete set null,
  store_data jsonb not null check (jsonb_typeof(store_data) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint jovan_public_stores_owner_required_for_live
    check (deleted_at is not null or owner_id is not null)
);

alter table public.jovan_public_stores
  add column if not exists deleted_at timestamptz;

alter table public.jovan_public_stores
  alter column owner_id drop not null;

alter table public.jovan_public_stores
  drop constraint if exists jovan_public_stores_owner_id_fkey;
alter table public.jovan_public_stores
  add constraint jovan_public_stores_owner_id_fkey
  foreign key (owner_id) references auth.users(id) on delete set null;

alter table public.jovan_public_stores
  drop constraint if exists jovan_public_stores_owner_required_for_live;
alter table public.jovan_public_stores
  add constraint jovan_public_stores_owner_required_for_live
  check (deleted_at is not null or owner_id is not null);

alter table public.jovan_public_stores enable row level security;
grant select on public.jovan_public_stores to anon, authenticated;
grant insert, update on public.jovan_public_stores to authenticated;

drop policy if exists "Anyone can view JOVAN stores" on public.jovan_public_stores;
drop policy if exists "Anyone can view active JOVAN stores" on public.jovan_public_stores;
create policy "Anyone can view active JOVAN stores"
  on public.jovan_public_stores for select
  to anon, authenticated
  using (deleted_at is null);

drop policy if exists "Vendors can view their own JOVAN stores" on public.jovan_public_stores;
create policy "Vendors can view their own JOVAN stores"
  on public.jovan_public_stores for select
  to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "Vendors can create their own JOVAN stores" on public.jovan_public_stores;
create policy "Vendors can create their own JOVAN stores"
  on public.jovan_public_stores for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists "Vendors can update their own JOVAN stores" on public.jovan_public_stores;
create policy "Vendors can update their own JOVAN stores"
  on public.jovan_public_stores for update
  to authenticated
  using (owner_id = (select auth.uid()) and deleted_at is null)
  with check (owner_id = (select auth.uid()));

create table if not exists public.jovan_store_payment_details (
  store_id text primary key references public.jovan_public_stores(store_id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  bank_name text not null default '',
  account_name text not null default '',
  account_number text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.jovan_store_payment_details enable row level security;
grant select on public.jovan_store_payment_details to authenticated;
grant insert, update on public.jovan_store_payment_details to authenticated;

drop policy if exists "Signed-in customers can view vendor payment details" on public.jovan_store_payment_details;
create policy "Signed-in customers can view vendor payment details"
  on public.jovan_store_payment_details for select
  to authenticated
  using (exists (
    select 1 from public.jovan_public_stores s
    where s.store_id = jovan_store_payment_details.store_id
      and s.deleted_at is null
  ));

drop policy if exists "Vendors can add payment details to their own stores" on public.jovan_store_payment_details;
create policy "Vendors can add payment details to their own stores"
  on public.jovan_store_payment_details for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.jovan_public_stores s
      where s.store_id = jovan_store_payment_details.store_id
        and s.owner_id = (select auth.uid())
        and s.deleted_at is null
    )
  );

drop policy if exists "Vendors can update payment details on their own stores" on public.jovan_store_payment_details;
create policy "Vendors can update payment details on their own stores"
  on public.jovan_store_payment_details for update
  to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.jovan_public_stores s
      where s.store_id = jovan_store_payment_details.store_id
        and s.owner_id = (select auth.uid())
        and s.deleted_at is null
    )
  )
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.jovan_public_stores s
      where s.store_id = jovan_store_payment_details.store_id
        and s.owner_id = (select auth.uid())
        and s.deleted_at is null
    )
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'jovan-store-images',
  'jovan-store-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Anyone can view JOVAN store images" on storage.objects;
create policy "Anyone can view JOVAN store images"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'jovan-store-images');

drop policy if exists "Vendors can upload their own JOVAN store images" on storage.objects;
create policy "Vendors can upload their own JOVAN store images"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'jovan-store-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Vendors can delete their own JOVAN store images" on storage.objects;
grant delete on storage.objects to authenticated;
create policy "Vendors can delete their own JOVAN store images"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'jovan-store-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
