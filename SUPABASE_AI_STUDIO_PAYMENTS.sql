-- Apply after SUPABASE_AI_STUDIO.sql and SUPABASE_PRICING_UPDATE.sql.
begin;

create table if not exists public.jovan_ai_studio_payment_requests (
  reference text primary key check (reference ~ '^JVAI-[A-F0-9]{16}$'),
  vendor_id uuid not null references auth.users(id) on delete cascade,
  vendor_email text not null check (length(vendor_email) between 3 and 320),
  amount_kobo integer not null default 950000 check (amount_kobo = 950000),
  status text not null default 'pending'
    check (status in ('pending', 'submitted', 'paid', 'rejected')),
  transfer_reference text,
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz,
  check (status not in ('submitted', 'paid') or transfer_reference is not null),
  check (status <> 'paid' or expires_at is not null)
);

create unique index if not exists jovan_ai_studio_payment_active_vendor_idx
  on public.jovan_ai_studio_payment_requests (vendor_id)
  where status in ('pending', 'submitted');
create unique index if not exists jovan_ai_studio_payment_transfer_reference_idx
  on public.jovan_ai_studio_payment_requests (transfer_reference)
  where status in ('submitted', 'paid');

alter table public.jovan_ai_studio_payment_requests enable row level security;
revoke all on public.jovan_ai_studio_payment_requests from public, anon, authenticated;
grant select, insert, update, delete on public.jovan_ai_studio_payment_requests to service_role;

create or replace function public.jovan_ai_studio_create_payment_request(
  p_vendor_id uuid,
  p_vendor_email text,
  p_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request public.jovan_ai_studio_payment_requests%rowtype;
  v_expires_at timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role required';
  end if;
  if p_vendor_id is null or p_vendor_email is null
     or length(p_vendor_email) not between 3 and 320
     or p_reference is null or p_reference !~ '^JVAI-[A-F0-9]{16}$' then
    raise exception 'Invalid AI Studio payment request';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_vendor_id::text, 908115));

  select plan.expires_at into v_expires_at
    from public.jovan_ai_studio_plans plan
   where plan.vendor_id = p_vendor_id
     and plan.tier = 'featured'
     and plan.expires_at > now();
  if found then
    return jsonb_build_object('active', true, 'expiresAt', v_expires_at, 'request', null);
  end if;

  select * into v_request
    from public.jovan_ai_studio_payment_requests request
   where request.vendor_id = p_vendor_id
     and request.status in ('pending', 'submitted')
   order by request.created_at desc
   limit 1;
  if found then
    return jsonb_build_object('active', false, 'expiresAt', null, 'request', to_jsonb(v_request));
  end if;

  insert into public.jovan_ai_studio_payment_requests
    (reference, vendor_id, vendor_email, amount_kobo)
  values
    (p_reference, p_vendor_id, lower(trim(p_vendor_email)), 950000)
  returning * into v_request;

  return jsonb_build_object('active', false, 'expiresAt', null, 'request', to_jsonb(v_request));
end;
$$;

create or replace function public.jovan_ai_studio_submit_payment(
  p_vendor_id uuid,
  p_reference text,
  p_transfer_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request public.jovan_ai_studio_payment_requests%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role required';
  end if;
  if p_vendor_id is null or p_reference is null or p_reference !~ '^JVAI-[A-F0-9]{16}$'
     or p_transfer_reference is null
     or length(trim(p_transfer_reference)) not between 3 and 120 then
    raise exception 'Invalid AI Studio transfer reference';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_vendor_id::text, 908115));
  select * into v_request
    from public.jovan_ai_studio_payment_requests request
   where request.reference = p_reference
     and request.vendor_id = p_vendor_id
   for update;
  if not found then
    return jsonb_build_object('updated', false, 'reason', 'not_found');
  end if;
  if v_request.status = 'submitted'
     and v_request.transfer_reference = trim(p_transfer_reference) then
    return jsonb_build_object('updated', true, 'payment', to_jsonb(v_request));
  end if;
  if v_request.status <> 'pending' then
    return jsonb_build_object('updated', false, 'reason', 'not_pending');
  end if;

  begin
    update public.jovan_ai_studio_payment_requests
       set status = 'submitted',
           transfer_reference = trim(p_transfer_reference),
           submitted_at = now()
     where reference = p_reference
     returning * into v_request;
  exception when unique_violation then
    return jsonb_build_object('updated', false, 'reason', 'transfer_reference_used');
  end;
  return jsonb_build_object('updated', true, 'payment', to_jsonb(v_request));
end;
$$;

create or replace function public.jovan_ai_studio_confirm_payment(
  p_reference text,
  p_admin_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request public.jovan_ai_studio_payment_requests%rowtype;
  v_expires_at timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role required';
  end if;
  if p_reference is null or p_reference !~ '^JVAI-[A-F0-9]{16}$' or p_admin_id is null then
    raise exception 'Invalid AI Studio payment review';
  end if;

  select * into v_request
    from public.jovan_ai_studio_payment_requests request
   where request.reference = p_reference
   for update;
  if not found or v_request.status <> 'submitted' then
    return jsonb_build_object('updated', false);
  end if;

  insert into public.jovan_ai_studio_plans as current_plan (vendor_id, tier, expires_at, updated_at)
  values (v_request.vendor_id, 'featured', now() + interval '1 month', now())
  on conflict (vendor_id) do update
     set tier = 'featured',
         expires_at = greatest(coalesce(current_plan.expires_at, now()), now())
           + interval '1 month',
         updated_at = now()
  returning expires_at into v_expires_at;

  update public.jovan_ai_studio_payment_requests
     set status = 'paid',
         reviewed_at = now(),
         reviewed_by = p_admin_id,
         expires_at = v_expires_at
   where reference = p_reference;

  return jsonb_build_object(
    'updated', true,
    'reference', p_reference,
    'status', 'paid',
    'expiresAt', v_expires_at
  );
end;
$$;

create or replace function public.jovan_ai_studio_reject_payment(
  p_reference text,
  p_admin_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request public.jovan_ai_studio_payment_requests%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role required';
  end if;
  if p_reference is null or p_reference !~ '^JVAI-[A-F0-9]{16}$' or p_admin_id is null then
    raise exception 'Invalid AI Studio payment review';
  end if;

  update public.jovan_ai_studio_payment_requests
     set status = 'rejected',
         reviewed_at = now(),
         reviewed_by = p_admin_id
   where reference = p_reference
     and status = 'submitted'
  returning * into v_request;
  if not found then
    return jsonb_build_object('updated', false);
  end if;

  return jsonb_build_object('updated', true, 'reference', p_reference, 'status', 'rejected');
end;
$$;

revoke all on function public.jovan_ai_studio_create_payment_request(uuid, text, text) from public, anon, authenticated;
revoke all on function public.jovan_ai_studio_submit_payment(uuid, text, text) from public, anon, authenticated;
revoke all on function public.jovan_ai_studio_confirm_payment(text, uuid) from public, anon, authenticated;
revoke all on function public.jovan_ai_studio_reject_payment(text, uuid) from public, anon, authenticated;
grant execute on function public.jovan_ai_studio_create_payment_request(uuid, text, text) to service_role;
grant execute on function public.jovan_ai_studio_submit_payment(uuid, text, text) to service_role;
grant execute on function public.jovan_ai_studio_confirm_payment(text, uuid) to service_role;
grant execute on function public.jovan_ai_studio_reject_payment(text, uuid) to service_role;

commit;
