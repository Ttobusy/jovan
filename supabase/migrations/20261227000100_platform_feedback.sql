-- Platform feedback / Rate JOVAN (real user-submitted, no fake reviews)
create table if not exists public.platform_feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid references auth.users(id) on delete set null,
  rating smallint not null check (rating between 1 and 5),
  kind text not null default 'review' check (kind in ('review','suggestion','problem','praise')),
  area text not null default 'Other',
  body text not null default '',
  contact_email text not null default '',
  page text not null default '',
  status text not null default 'new' check (status in ('new','reviewed','closed'))
);

alter table public.platform_feedback enable row level security;

drop policy if exists "platform_feedback_insert_anyone" on public.platform_feedback;
create policy "platform_feedback_insert_anyone"
  on public.platform_feedback for insert
  to anon, authenticated
  with check (
    status = 'new'
    and (user_id is null or user_id = auth.uid())
    and length(coalesce(body,'')) <= 2000
    and length(coalesce(contact_email,'')) <= 254
  );

drop policy if exists "platform_feedback_admin_select" on public.platform_feedback;
create policy "platform_feedback_admin_select"
  on public.platform_feedback for select
  to authenticated
  using (public.is_admin());

drop policy if exists "platform_feedback_admin_update" on public.platform_feedback;
create policy "platform_feedback_admin_update"
  on public.platform_feedback for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "platform_feedback_admin_delete" on public.platform_feedback;
create policy "platform_feedback_admin_delete"
  on public.platform_feedback for delete
  to authenticated
  using (public.is_admin());

grant insert on table public.platform_feedback to anon, authenticated;
grant select, update, delete on table public.platform_feedback to authenticated;
