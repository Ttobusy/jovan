create or replace function public.jovan_set_initial_auth_role()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  requested_role text;
begin
  requested_role := new.raw_user_meta_data ->> 'role';
  if requested_role in ('vendor', 'customer') then
    new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb)
      || jsonb_build_object('role', requested_role);
  end if;
  return new;
end;
$$;

drop trigger if exists jovan_set_initial_auth_role on auth.users;
create trigger jovan_set_initial_auth_role
  before insert on auth.users
  for each row execute function public.jovan_set_initial_auth_role();

update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
     || jsonb_build_object('role', raw_user_meta_data ->> 'role')
 where raw_user_meta_data ->> 'role' in ('vendor', 'customer')
   and raw_app_meta_data ->> 'role' is distinct from raw_user_meta_data ->> 'role';

create table if not exists public.jovan_ai_studio_plans (
  vendor_id uuid primary key references auth.users(id) on delete cascade,
  tier text not null check (tier in ('free', 'pro', 'featured')),
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.jovan_ai_studio_plans enable row level security;
revoke all on public.jovan_ai_studio_plans from public, anon, authenticated;
grant select, insert, update, delete on public.jovan_ai_studio_plans to service_role;

create table if not exists public.jovan_ai_studio_events (
  request_id uuid primary key,
  vendor_id uuid not null references auth.users(id) on delete cascade,
  period_start date not null,
  action text not null check (action in ('questions', 'generate', 'edit', 'product_description', 'social_caption')),
  status text not null check (status in ('reserved', 'completed', 'failed')),
  model text not null default '',
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  cost_usd numeric(12, 8) not null default 0 check (cost_usd >= 0),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists jovan_ai_studio_events_vendor_period_idx
  on public.jovan_ai_studio_events (vendor_id, period_start, created_at desc);
create index if not exists jovan_ai_studio_events_vendor_recent_idx
  on public.jovan_ai_studio_events (vendor_id, created_at desc)
  where status in ('reserved', 'completed');
create index if not exists jovan_ai_studio_events_vendor_rate_limit_idx
  on public.jovan_ai_studio_events (vendor_id, created_at desc);

alter table public.jovan_ai_studio_events enable row level security;
revoke all on public.jovan_ai_studio_events from public, anon, authenticated;
grant select, insert, update, delete on public.jovan_ai_studio_events to service_role;

create or replace function public.jovan_ai_studio_usage(p_vendor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_period_start date;
  v_period text;
  v_tier text := 'free';
  v_limit integer := 3;
  v_used integer := 0;
  v_input_tokens bigint := 0;
  v_output_tokens bigint := 0;
  v_cost_usd numeric(12, 8) := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role required';
  end if;
  if p_vendor_id is null then
    raise exception 'Vendor id is required';
  end if;

  select plan.tier into v_tier
    from public.jovan_ai_studio_plans plan
   where plan.vendor_id = p_vendor_id
     and (plan.expires_at is null or plan.expires_at > now());
  v_tier := coalesce(v_tier, 'free');
  v_period := case when v_tier = 'featured' then 'day' else 'month' end;
  v_period_start := case when v_period = 'day'
    then (now() at time zone 'utc')::date
    else date_trunc('month', now() at time zone 'utc')::date
  end;
  v_limit := case v_tier when 'pro' then 50 when 'featured' then 200 else 3 end;

  select count(*) filter (where event.status in ('reserved', 'completed')),
         coalesce(sum(event.input_tokens) filter (where event.status = 'completed'), 0),
         coalesce(sum(event.output_tokens) filter (where event.status = 'completed'), 0),
         coalesce(sum(event.cost_usd) filter (where event.status = 'completed'), 0)
    into v_used, v_input_tokens, v_output_tokens, v_cost_usd
    from public.jovan_ai_studio_events event
   where event.vendor_id = p_vendor_id
     and (
       (v_period = 'day' and (event.created_at at time zone 'utc')::date = v_period_start)
       or (v_period = 'month' and event.period_start = v_period_start)
     );

  return jsonb_build_object(
    'tier', v_tier,
    'period', v_period,
    'used', v_used,
    'limit', v_limit,
    'remaining', case when v_limit is null then null else greatest(v_limit - v_used, 0) end,
    'inputTokens', v_input_tokens,
    'outputTokens', v_output_tokens,
    'costUsd', v_cost_usd,
    'periodStart', v_period_start,
    'resetsAt', case when v_period = 'day'
      then (v_period_start + 1)::text
      else (v_period_start + interval '1 month')::date::text
    end
  );
end;
$$;

create or replace function public.jovan_ai_studio_reserve(
  p_vendor_id uuid,
  p_request_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_period_start date;
  v_period text;
  v_tier text := 'free';
  v_limit integer := 3;
  v_used integer := 0;
  v_recent integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role required';
  end if;
  if p_vendor_id is null or p_request_id is null or
     p_action not in ('questions', 'generate', 'edit', 'product_description', 'social_caption') then
    raise exception 'Invalid AI Studio reservation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_vendor_id::text, 907321));

  select plan.tier into v_tier
    from public.jovan_ai_studio_plans plan
   where plan.vendor_id = p_vendor_id
     and (plan.expires_at is null or plan.expires_at > now());
  v_tier := coalesce(v_tier, 'free');
  v_period := case when v_tier = 'featured' then 'day' else 'month' end;
  v_period_start := case when v_period = 'day'
    then (now() at time zone 'utc')::date
    else date_trunc('month', now() at time zone 'utc')::date
  end;
  v_limit := case v_tier when 'pro' then 50 when 'featured' then 200 else 3 end;

  select count(*) into v_used
    from public.jovan_ai_studio_events event
   where event.vendor_id = p_vendor_id
     and (
       (v_period = 'day' and (event.created_at at time zone 'utc')::date = v_period_start)
       or (v_period = 'month' and event.period_start = v_period_start)
     )
     and event.status in ('reserved', 'completed');

  select count(*) into v_recent
    from public.jovan_ai_studio_events event
   where event.vendor_id = p_vendor_id
     and event.created_at > now() - interval '1 minute'
     and event.status in ('reserved', 'completed', 'failed');

  if v_recent >= 8 then
    return jsonb_build_object('allowed', false, 'reason', 'rate_limited',
      'tier', v_tier, 'period', v_period, 'used', v_used, 'limit', v_limit);
  end if;
  if v_limit is not null and v_used >= v_limit then
    return jsonb_build_object('allowed', false,
      'reason', case when v_period = 'day' then 'daily_limit' else 'monthly_limit' end,
      'tier', v_tier, 'period', v_period, 'used', v_used, 'limit', v_limit);
  end if;

  insert into public.jovan_ai_studio_events
    (request_id, vendor_id, period_start, action, status)
  values
    (p_request_id, p_vendor_id, v_period_start, p_action, 'reserved');

  return jsonb_build_object('allowed', true, 'tier', v_tier, 'period', v_period,
    'used', v_used + 1, 'limit', v_limit);
end;
$$;

create or replace function public.jovan_ai_studio_complete(
  p_request_id uuid,
  p_model text,
  p_input_tokens integer,
  p_output_tokens integer,
  p_cost_usd numeric
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role required';
  end if;
  update public.jovan_ai_studio_events
     set status = 'completed',
         model = left(coalesce(p_model, ''), 100),
         input_tokens = greatest(coalesce(p_input_tokens, 0), 0),
         output_tokens = greatest(coalesce(p_output_tokens, 0), 0),
         cost_usd = greatest(coalesce(p_cost_usd, 0), 0),
         completed_at = now()
   where request_id = p_request_id
     and status = 'reserved';
  return found;
end;
$$;

create or replace function public.jovan_ai_studio_fail(p_request_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role required';
  end if;
  update public.jovan_ai_studio_events
     set status = 'failed',
         completed_at = now()
   where request_id = p_request_id
     and status = 'reserved';
  return found;
end;
$$;

revoke all on function public.jovan_ai_studio_usage(uuid) from public, anon, authenticated;
revoke all on function public.jovan_ai_studio_reserve(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.jovan_ai_studio_complete(uuid, text, integer, integer, numeric) from public, anon, authenticated;
revoke all on function public.jovan_ai_studio_fail(uuid) from public, anon, authenticated;
grant execute on function public.jovan_ai_studio_usage(uuid) to service_role;
grant execute on function public.jovan_ai_studio_reserve(uuid, uuid, text) to service_role;
grant execute on function public.jovan_ai_studio_complete(uuid, text, integer, integer, numeric) to service_role;
grant execute on function public.jovan_ai_studio_fail(uuid) to service_role;
