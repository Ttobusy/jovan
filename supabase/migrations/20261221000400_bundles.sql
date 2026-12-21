-- JOVAN rebuild · 0014 · account bundles (subscriptions with benefits, expiry
-- reminders and activation by JOVAN after payment).

alter table public.subscriptions alter column vendor_id drop not null;
alter table public.subscriptions
  add column account_id uuid references public.profiles (id) on delete cascade,
  add column benefits jsonb not null default '[]'::jsonb,
  add column starts_at timestamptz not null default now(),
  add column last_reminder_at timestamptz,
  add column submitted_at timestamptz,
  add column submitted_reference text,
  add column submitted_note text;

alter table public.subscriptions
  add constraint subscriptions_owner_check check (vendor_id is not null or account_id is not null);

create unique index if not exists subscriptions_one_active_account
  on public.subscriptions (account_id) where status = 'active' and account_id is not null;
create index if not exists subscriptions_account_idx on public.subscriptions (account_id, status);

drop policy if exists subscriptions_account_read on public.subscriptions;
create policy subscriptions_account_read on public.subscriptions for select
  using (account_id = auth.uid());
-- Bundle requests are created by the server (api/account.js), not the browser,
-- so the amount and benefits cannot be forged.

create or replace view public.account_bundles with (security_invoker = true) as
  select id, account_id, plan, status, benefits, starts_at, current_period_end, last_reminder_at
  from public.subscriptions where account_id is not null;
grant select on public.account_bundles to authenticated;

-- ── Activate a paid bundle (JOVAN admin only) ────────────────────────────
create or replace function public.activate_subscription(p_id uuid, p_actor uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v public.subscriptions; v_end timestamptz; v_owner uuid; v_role public.user_role;
begin
  select role into v_role from public.profiles where id = p_actor;
  if v_role <> 'admin' then raise exception 'Only JOVAN can activate a bundle'; end if;
  select * into v from public.subscriptions where id = p_id for update;
  if not found then raise exception 'Bundle request not found'; end if;
  if v.status = 'active' then return; end if;
  if v.status not in ('pending', 'past_due', 'expired') then raise exception 'This bundle cannot be activated'; end if;

  v_end := now() + case when v.plan = 'pro' then interval '1 month' else interval '30 days' end;
  v_owner := coalesce(v.account_id, (select owner_id from public.vendors where id = v.vendor_id));

  update public.subscriptions set
    status = 'active', starts_at = now(), current_period_start = now(),
    current_period_end = v_end, last_reminder_at = null
    where id = p_id;

  update public.vendors set
    plan = case when v.plan = 'pro' then 'pro'::public.plan_tier else 'featured'::public.plan_tier end,
    featured_until = greatest(coalesce(featured_until, now()),
      least(v_end, now() + case when v.plan = 'pro' then interval '14 days' else interval '30 days' end))
    where owner_id = v_owner;

  perform public.send_notification(v_owner, 'bundle', 'Your ' || v.plan || ' bundle is active',
    'Your benefits are on until ' || to_char(v_end, 'DD Mon YYYY') || '.',
    jsonb_build_object('subscription_id', p_id));
end $$;
revoke all on function public.activate_subscription(uuid, uuid) from public, anon, authenticated;
grant execute on function public.activate_subscription(uuid, uuid) to service_role;

-- ── Expire and revert ───────────────────────────────────────────────────
create or replace function public.expire_subscriptions()
returns integer language plpgsql security definer set search_path = public as $$
declare v_count integer := 0;
begin
  update public.subscriptions set status = 'expired'
    where status = 'active' and current_period_end < now();
  get diagnostics v_count = row_count;
  update public.vendors v set plan = 'free', featured_until = null
    where v.plan in ('pro', 'featured')
      and not exists (select 1 from public.subscriptions s
        where s.status = 'active' and (s.vendor_id = v.id or s.account_id = v.owner_id));
  return v_count;
end $$;

-- ── Weekly expiry reminder ──────────────────────────────────────────────
create or replace function public.remind_expiring_subscriptions()
returns integer language plpgsql security definer set search_path = public as $$
declare v record; v_count integer := 0; v_owner uuid;
begin
  for v in
    select * from public.subscriptions
    where status = 'active' and current_period_end is not null
      and current_period_end < now() + interval '14 days'
      and (last_reminder_at is null or last_reminder_at < now() - interval '7 days')
  loop
    v_owner := coalesce(v.account_id, (select owner_id from public.vendors where id = v.vendor_id));
    if v_owner is not null then
      perform public.send_notification(v_owner, 'bundle',
        'Your ' || v.plan || ' bundle ends on ' || to_char(v.current_period_end, 'DD Mon YYYY'),
        'Renew to keep your benefits. Open your bundle page to see what is included.',
        jsonb_build_object('subscription_id', v.id));
      update public.subscriptions set last_reminder_at = now() where id = v.id;
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end $$;

revoke all on function public.expire_subscriptions() from public, anon, authenticated;
revoke all on function public.remind_expiring_subscriptions() from public, anon, authenticated;
grant execute on function public.expire_subscriptions() to service_role;
grant execute on function public.remind_expiring_subscriptions() to service_role;

-- Benefits shown on the pricing page, the bundle page and the member greeting.
update public.platform_settings
set value = jsonb_set(
  jsonb_set(value, '{plans,pro,includes}',
    '["20 AI Studio drafts a month","Featured store placement for 14 days","Pro badge on your store","Priority support","Advanced sales analytics"]'::jsonb, true),
  '{plans,featured,includes}',
  '["Featured badge on your store","Home and marketplace placement for 30 days","5 AI Studio drafts","Priority support"]'::jsonb, true)
where key = 'pricing';
