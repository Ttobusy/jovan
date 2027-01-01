-- ============================================================================
-- BizLedger · 0017 what happens when the time runs out
-- New records stop 7 days after the free days or the paid time end. Reading,
-- reports, exports and settings carry on. A connected JOVAN store has no limit.
-- ============================================================================

-- Nobody is stopped sooner than a week after this is switched on.
create table if not exists public.plan_rules (
  only_row      boolean primary key default true check (only_row),
  enforced_from timestamptz not null default now() + interval '7 days'
);
insert into public.plan_rules default values on conflict do nothing;
alter table public.plan_rules enable row level security;
revoke all on public.plan_rules from public, anon, authenticated;

-- Disconnecting JOVAN starts the 7 days; it does not use up days that ended long ago.
alter table public.subscriptions add column if not exists jovan_until timestamptz;
create or replace function public.note_jovan_ended()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.subscriptions set jovan_until = now() where business_id = old.business_id;
  return null;
end $$;
revoke all on function public.note_jovan_ended() from public, anon, authenticated;
drop trigger if exists shop_stores_ended on public.shop_stores;
create trigger shop_stores_ended after delete on public.shop_stores
  for each row execute function public.note_jovan_ended();

-- When new records stop. Null means never: a JOVAN store is connected.
create or replace function public.plan_stops_at(p_business_id uuid)
returns timestamptz
language sql stable security definer set search_path = public
as $$
  select greatest(
      (select enforced_from from public.plan_rules),
      greatest(b.trial_ends_at, s.trial_ends_at, s.current_period_end, s.jovan_until) + interval '7 days')
    from public.businesses b
    left join public.subscriptions s on s.business_id = b.id
   where b.id = p_business_id
     and coalesce(b.trial_ends_at, s.trial_ends_at, s.current_period_end, s.jovan_until) is not null
     and not exists (select 1 from public.shop_stores j where j.business_id = b.id)
$$;
revoke all on function public.plan_stops_at(uuid) from public, anon, authenticated;

-- For the app: staff need to know that records are off, but not the plan itself.
create or replace function public.plan_limit(p_business_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v timestamptz;
begin
  if not public.is_business_member(p_business_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  v := public.plan_stops_at(p_business_id);
  return jsonb_build_object('stops_at', v, 'stopped', coalesce(v <= now(), false));
end $$;
revoke all on function public.plan_limit(uuid) from public, anon;
grant execute on function public.plan_limit(uuid) to authenticated;

-- One check on the tables themselves, so the app, the task bot, imports and
-- connected shops all meet it. People who don't belong to the business are left
-- to the rules that already turn them away.
create or replace function public.stop_without_plan()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare v_biz uuid;
begin
  -- Changes that follow from another change, such as turning a key off, go through.
  if pg_trigger_depth() <= 1 then
    if tg_op = 'DELETE' then v_biz := old.business_id; else v_biz := new.business_id; end if;
    if public.is_business_member(v_biz) and public.plan_stops_at(v_biz) <= now() then
      raise exception 'New records are off because this business has no plan. The owner can choose one in Settings, under Billing. Everything already recorded is safe.'
        using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.stop_without_plan() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['products','customers','suppliers','sales','payments','inventory_movements','purchases','expenses','debts','employees','payroll_runs','payroll_items'] loop
    execute format('drop trigger if exists %I on public.%I', 'a_stop_without_plan', t);
    execute format('create trigger a_stop_without_plan before insert or update or delete on public.%I for each row execute function public.stop_without_plan()', t);
  end loop;
end $$;
