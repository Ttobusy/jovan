-- ============================================================================
-- BizLedger · 0016 paying for a plan
-- A payment buys one month or one year; nothing is charged again by itself.
-- The price is set here. Only the server, after asking Paystack, marks a
-- payment as paid, so nobody can switch on their own plan.
-- ============================================================================

-- Until now an owner's own login could edit the plan record directly.
drop policy if exists subscriptions_insert on public.subscriptions;
drop policy if exists subscriptions_update on public.subscriptions;
drop policy if exists billing_events_insert on public.billing_events;

-- Owners still edit their business, but not its standing or its trial.
-- Runs as the caller: our own functions and the server are not held back.
create or replace function public.guard_business_standing()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if tg_op = 'INSERT' then
    new.status := 'trial';
    new.trial_ends_at := now() + interval '14 days';
  elsif new.status is distinct from old.status or new.trial_ends_at is distinct from old.trial_ends_at then
    raise exception 'the plan can only be changed by paying' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists businesses_guard_standing on public.businesses;
create trigger businesses_guard_standing before insert or update on public.businesses
  for each row execute function public.guard_business_standing();

create table if not exists public.plan_payments (
  reference    text primary key,
  business_id  uuid references public.businesses(id) on delete set null,
  plan_code    text not null check (plan_code in ('monthly','yearly')),
  amount_kobo  bigint not null check (amount_kobo > 0),
  -- review: money arrived but not the amount we asked for
  status       text not null default 'pending' check (status in ('pending','paid','failed','review')),
  paid_kobo    bigint,
  channel      text,
  period_start timestamptz,
  period_end   timestamptz,
  paid_at      timestamptz,
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists plan_payments_business_idx on public.plan_payments(business_id, created_at desc);
alter table public.plan_payments enable row level security;
revoke all on public.plan_payments from public, anon, authenticated;
grant select on public.plan_payments to authenticated;
grant all on public.plan_payments to service_role;
drop policy if exists plan_payments_select on public.plan_payments;
create policy plan_payments_select on public.plan_payments for select
  using (public.is_super_admin() or (public.is_business_member(business_id) and public.business_role(business_id) = 'owner'));

create or replace function public.plan_price_kobo(p_plan text)
returns bigint language sql immutable set search_path = public
as $$ select case p_plan when 'monthly' then 500000::bigint when 'yearly' then 5000000::bigint end $$;

-- The owner chooses a plan; the amount to ask Paystack for comes back.
create or replace function public.start_plan_payment(p_business_id uuid, p_plan text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kobo bigint := public.plan_price_kobo(p_plan);
  v_ref  text;
begin
  if not public.is_business_member(p_business_id) or public.business_role(p_business_id) is distinct from 'owner' then
    raise exception 'only the owner can pay for the plan' using errcode = '42501';
  end if;
  if v_kobo is null then raise exception 'choose the monthly or the yearly plan'; end if;
  if exists (select 1 from public.businesses where id = p_business_id and status = 'suspended') then
    raise exception 'this account is suspended. Contact us before paying';
  end if;
  if exists (select 1 from public.shop_stores where business_id = p_business_id) then
    raise exception 'BizLedger is already free for you while your JOVAN store is connected';
  end if;
  if (select count(*) from public.plan_payments where business_id = p_business_id and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'too many tries. Wait an hour and try again';
  end if;
  v_ref := 'BL' || upper(replace(gen_random_uuid()::text, '-', ''));
  insert into public.plan_payments (reference, business_id, plan_code, amount_kobo, created_by)
  values (v_ref, p_business_id, p_plan, v_kobo, auth.uid());
  return jsonb_build_object('reference', v_ref, 'amount_kobo', v_kobo);
end;
$$;
revoke all on function public.start_plan_payment(uuid, text) from public, anon;
grant execute on function public.start_plan_payment(uuid, text) to authenticated;

-- Called by the server with what Paystack itself reported. Safe to repeat.
create or replace function public.settle_plan_payment(
  p_reference text, p_outcome text, p_paid_kobo bigint default null, p_currency text default null,
  p_channel text default null, p_paid_at timestamptz default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v     public.plan_payments;
  v_sub public.subscriptions;
  v_from timestamptz;
  v_to   timestamptz;
begin
  select * into v from public.plan_payments where reference = p_reference for update;
  if not found then return 'unknown'; end if;
  if v.status in ('paid','review') then return v.status; end if;

  if p_outcome = 'failed' then
    update public.plan_payments set status = 'failed' where reference = p_reference;
    return 'failed';
  elsif p_outcome is distinct from 'success' then
    return v.status;
  end if;

  if v.business_id is null or p_currency is distinct from 'NGN' or p_paid_kobo is distinct from v.amount_kobo then
    update public.plan_payments set status = 'review', paid_kobo = p_paid_kobo, channel = p_channel, paid_at = coalesce(p_paid_at, now())
     where reference = p_reference;
    insert into public.billing_events (business_id, event, reference, payload)
    values (v.business_id, 'payment.review', p_reference, jsonb_build_object('asked_kobo', v.amount_kobo, 'paid_kobo', p_paid_kobo, 'currency', p_currency));
    return 'review';
  end if;

  insert into public.subscriptions (business_id) values (v.business_id) on conflict (business_id) do nothing;
  select * into v_sub from public.subscriptions where business_id = v.business_id for update;

  -- Paying early never costs anyone their free days or the time already paid for.
  select greatest(now(), v_sub.current_period_end, v_sub.trial_ends_at, b.trial_ends_at) into v_from
    from public.businesses b where b.id = v.business_id;
  v_to := v_from + case v.plan_code when 'yearly' then interval '1 year' else interval '1 month' end;

  update public.subscriptions
     set plan_code = v.plan_code, interval = v.plan_code, status = 'active', amount = v.amount_kobo / 100.0, currency = 'NGN',
         current_period_start = case when v_sub.status = 'active' and v_sub.current_period_end > now() then v_sub.current_period_start else now() end,
         current_period_end = v_to, cancelled_at = null, updated_at = now()
   where business_id = v.business_id;
  update public.businesses set status = 'active' where id = v.business_id and status <> 'suspended';
  update public.plan_payments
     set status = 'paid', paid_kobo = p_paid_kobo, channel = p_channel, paid_at = coalesce(p_paid_at, now()), period_start = v_from, period_end = v_to
   where reference = p_reference;
  insert into public.billing_events (business_id, event, reference, payload)
  values (v.business_id, 'payment.paid', p_reference, jsonb_build_object('plan', v.plan_code, 'kobo', p_paid_kobo, 'channel', p_channel, 'until', v_to));
  return 'paid';
end;
$$;
revoke all on function public.settle_plan_payment(text, text, bigint, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.settle_plan_payment(text, text, bigint, text, text, timestamptz) to service_role;
