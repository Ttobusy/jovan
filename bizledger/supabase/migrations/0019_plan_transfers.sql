-- ============================================================================
-- BizLedger · 0019 paying for a plan by bank transfer
-- The owner pays, enters the payment's details with a screenshot, and gets a proof
-- code to send that opens them. None of that is payment: a plan starts
-- only when a platform admin has seen the money and confirms it here.
-- ============================================================================

-- An admin can now start plans, so nobody may create a profile that is one.
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert
  with check (id = auth.uid() and not is_super_admin);

-- The account customers pay into. Typed in by the admin, never kept in the code.
create table if not exists public.plan_bank (
  only_row       boolean primary key default true check (only_row),
  bank_name      text not null check (length(bank_name) between 2 and 60),
  account_number text not null check (account_number ~ '^[0-9]{10}$'),
  account_name   text not null check (length(account_name) between 2 and 100),
  updated_by     uuid references public.profiles(id) on delete set null,
  updated_at     timestamptz not null default now()
);
alter table public.plan_bank enable row level security;
revoke all on public.plan_bank from public, anon, authenticated;

create or replace function public.plan_bank_details()
returns jsonb
language sql stable security definer set search_path = public
as $$ select jsonb_build_object('bank_name', bank_name, 'account_number', account_number, 'account_name', account_name) from public.plan_bank $$;
revoke all on function public.plan_bank_details() from public, anon;
grant execute on function public.plan_bank_details() to authenticated;

create or replace function public.set_plan_bank(p_bank_name text, p_account_number text, p_account_name text)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_number text := regexp_replace(coalesce(p_account_number, ''), '[\s-]', '', 'g');
begin
  if not public.is_super_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_number !~ '^[0-9]{10}$' then raise exception 'the account number must have 10 digits'; end if;
  if length(trim(coalesce(p_bank_name, ''))) < 2 or length(trim(coalesce(p_account_name, ''))) < 2 then
    raise exception 'fill in the bank and the name on the account';
  end if;
  insert into public.plan_bank (bank_name, account_number, account_name, updated_by)
  values (left(trim(p_bank_name), 60), v_number, left(trim(p_account_name), 100), auth.uid())
  on conflict (only_row) do update set bank_name = excluded.bank_name, account_number = excluded.account_number,
    account_name = excluded.account_name, updated_by = excluded.updated_by, updated_at = now();
  insert into public.billing_events (event, payload)
  values ('admin.bank_changed', jsonb_build_object('ends_in', right(v_number, 4), 'by', auth.uid()));
end $$;
revoke all on function public.set_plan_bank(text, text, text) from public, anon;
grant execute on function public.set_plan_bank(text, text, text) to authenticated;

alter table public.plan_payments
  add column if not exists method      text not null default 'online' check (method in ('online','transfer')),
  add column if not exists sender_name text,
  add column if not exists sent_kobo   bigint,
  add column if not exists bank_ref    text,
  -- Compared the way a person would: ignoring case, spaces and dashes.
  add column if not exists bank_ref_flat text generated always as (regexp_replace(upper(bank_ref), '[^A-Z0-9]', '', 'g')) stored,
  add column if not exists sent_at     timestamptz,
  add column if not exists note        text,
  add column if not exists decided_by  uuid references public.profiles(id) on delete set null,
  add column if not exists decided_at  timestamptz;
-- sent: the owner says the transfer was made; nobody has checked yet
alter table public.plan_payments drop constraint if exists plan_payments_status_check;
alter table public.plan_payments add constraint plan_payments_status_check
  check (status in ('pending','sent','paid','failed','review'));

create index if not exists plan_payments_bank_ref_idx on public.plan_payments(bank_ref_flat);

-- Screenshots sit apart, so no list ever loads them.
create table if not exists public.plan_proofs (
  reference text primary key references public.plan_payments(reference) on delete cascade,
  image     text not null check (image ~ '^data:image/(jpeg|png|webp);base64,' and length(image) <= 1200000)
);
alter table public.plan_proofs enable row level security;
revoke all on public.plan_proofs from public, anon, authenticated;

create or replace function public.plan_proof_image(p_reference text)
returns text
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_super_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select image from public.plan_proofs where reference = p_reference);
end $$;
revoke all on function public.plan_proof_image(text) from public, anon;
grant execute on function public.plan_proof_image(text) to authenticated;

-- Opens a transfer. Its proof code is worked out from the reference.
create or replace function public.start_plan_transfer(p_business_id uuid, p_plan text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v public.plan_payments; v_ref text;
begin
  if not public.is_business_member(p_business_id) or public.business_role(p_business_id) is distinct from 'owner' then
    raise exception 'only the owner can pay for the plan' using errcode = '42501';
  end if;
  if not exists (select 1 from public.plan_bank) then raise exception 'bank transfer is not available yet'; end if;
  perform 1 from public.businesses where id = p_business_id for update;
  if exists (select 1 from public.plan_payments where business_id = p_business_id and status = 'sent') then
    raise exception 'we are still checking your last transfer, so there is nothing more to pay';
  end if;
  -- Opening the page again, or trying again after a refusal, keeps the same code.
  select * into v from public.plan_payments
   where business_id = p_business_id and plan_code = p_plan and method = 'transfer' and status in ('pending','failed')
     and amount_kobo = public.plan_price_kobo(p_plan) and created_at > now() - interval '30 days'
   order by created_at desc limit 1;
  if not found then
    v_ref := public.start_plan_payment(p_business_id, p_plan)->>'reference';
    update public.plan_payments set method = 'transfer' where reference = v_ref returning * into v;
  end if;
  return jsonb_build_object('reference', v.reference, 'amount_kobo', v.amount_kobo);
end $$;
revoke all on function public.start_plan_transfer(uuid, text) from public, anon;
grant execute on function public.start_plan_transfer(uuid, text) to authenticated;

-- The owner says the money was sent. This does not start the plan.
create or replace function public.plan_transfer_sent(p_reference text, p_sender_name text, p_bank_ref text, p_sent_kobo bigint, p_image text)
returns text
language plpgsql security definer set search_path = public
as $$
declare v public.plan_payments;
begin
  select * into v from public.plan_payments where reference = p_reference and method = 'transfer' for update;
  if not found or not public.is_business_member(v.business_id) or public.business_role(v.business_id) is distinct from 'owner' then
    raise exception 'only the owner can pay for the plan' using errcode = '42501';
  end if;
  if v.status not in ('pending','failed') then return v.status; end if;
  if length(trim(coalesce(p_sender_name, ''))) < 2 then raise exception 'type the name on the account you sent it from'; end if;
  if length(regexp_replace(coalesce(p_bank_ref, ''), '[^A-Za-z0-9]', '', 'g')) < 4 then raise exception 'enter the bank reference or session ID from your receipt'; end if;
  if coalesce(p_sent_kobo, 0) <= 0 then raise exception 'enter the amount you sent'; end if;
  if coalesce(p_image, '') !~ '^data:image/(jpeg|png|webp);base64,' or length(p_image) > 1200000 then raise exception 'add the screenshot of your transfer'; end if;
  if exists (select 1 from public.plan_payments where business_id = v.business_id and status = 'sent') then
    raise exception 'we are still checking your last transfer, so there is nothing more to pay';
  end if;
  update public.plan_payments set status = 'sent', sender_name = left(trim(p_sender_name), 100), bank_ref = left(trim(p_bank_ref), 100),
    sent_kobo = p_sent_kobo, sent_at = now() where reference = p_reference;
  insert into public.plan_proofs (reference, image) values (p_reference, p_image)
  on conflict (reference) do update set image = excluded.image;
  insert into public.billing_events (business_id, event, reference) values (v.business_id, 'transfer.sent', p_reference);
  return 'sent';
end $$;
revoke all on function public.plan_transfer_sent(text, text, text, bigint, text) from public, anon;
grant execute on function public.plan_transfer_sent(text, text, text, bigint, text) to authenticated;

-- The admin has looked at the bank account. Safe to repeat.
create or replace function public.decide_plan_transfer(p_reference text, p_arrived boolean, p_note text default null)
returns text
language plpgsql security definer set search_path = public
as $$
declare v public.plan_payments; v_status text;
begin
  if not public.is_super_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v from public.plan_payments where reference = p_reference and method = 'transfer' for update;
  if not found then raise exception 'that transfer no longer exists'; end if;
  if v.status in ('paid','review') then return v.status; end if;
  if p_arrived then
    if exists (select 1 from public.plan_payments where bank_ref_flat = v.bank_ref_flat and reference <> v.reference and status = 'paid') then
      raise exception 'this bank reference already paid for another plan. One transfer cannot pay twice';
    end if;
    v_status := public.settle_plan_payment(p_reference, 'success', v.amount_kobo, 'NGN', 'bank_transfer', now());
    update public.plan_payments set note = null, decided_by = auth.uid(), decided_at = now() where reference = p_reference;
    return v_status;
  end if;
  if length(trim(coalesce(p_note, ''))) < 3 then raise exception 'say why, so the owner knows what to do'; end if;
  update public.plan_payments set status = 'failed', note = left(trim(p_note), 300), decided_by = auth.uid(), decided_at = now() where reference = p_reference;
  insert into public.billing_events (business_id, event, reference, payload)
  values (v.business_id, 'transfer.declined', p_reference, jsonb_build_object('by', auth.uid()));
  return 'failed';
end $$;
revoke all on function public.decide_plan_transfer(text, boolean, text) from public, anon;
grant execute on function public.decide_plan_transfer(text, boolean, text) to authenticated;

-- Someone who has paid should not wait for us to check. Recording stays open for
-- 2 days after they say so, unless an earlier claim of theirs turned out false.
create or replace function public.plan_stops_at(p_business_id uuid)
returns timestamptz
language sql stable security definer set search_path = public
as $$
  select greatest(
      (select enforced_from from public.plan_rules),
      greatest(b.trial_ends_at, s.trial_ends_at, s.current_period_end, s.jovan_until) + interval '7 days',
      (select max(p.sent_at) + interval '2 days' from public.plan_payments p
        where p.business_id = b.id and p.status = 'sent'
          and not exists (select 1 from public.plan_payments d
                where d.business_id = b.id and d.method = 'transfer' and d.status <> 'paid' and d.decided_at > now() - interval '90 days')))
    from public.businesses b
    left join public.subscriptions s on s.business_id = b.id
   where b.id = p_business_id
     and coalesce(b.trial_ends_at, s.trial_ends_at, s.current_period_end, s.jovan_until) is not null
     and not exists (select 1 from public.shop_stores j where j.business_id = b.id)
$$;

create or replace function public.plan_limit(p_business_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v timestamptz;
begin
  if not public.is_business_member(p_business_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  v := public.plan_stops_at(p_business_id);
  return jsonb_build_object('stops_at', v, 'stopped', coalesce(v <= now(), false),
    'checking', exists (select 1 from public.plan_payments where business_id = p_business_id and status = 'sent'));
end $$;
