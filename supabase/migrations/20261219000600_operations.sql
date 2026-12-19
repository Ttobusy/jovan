-- JOVAN rebuild · 0006 · operations: vendor reviews, admin tools, rate limits, manual refunds

-- ── Vendors can read reviews on their own products ───────────────────────
create policy reviews_vendor_read on public.reviews for select
  using (public.owns_vendor(vendor_id));

-- ── Support inbox: admins may update status (RLS restricts to admins) ────
grant update on public.support_tickets to authenticated;

-- ── Rate limiting (server-only, shared across serverless instances) ──────
create table public.rate_limits (
  key          text primary key,
  window_start timestamptz not null default now(),
  count        integer not null default 0
);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;

create or replace function public.check_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_row public.rate_limits;
begin
  if p_limit < 1 or p_window_seconds < 1 then return true; end if;
  insert into public.rate_limits (key) values (p_key) on conflict (key) do nothing;
  select * into v_row from public.rate_limits where key = p_key for update;
  if v_row.window_start < now() - make_interval(secs => p_window_seconds) then
    update public.rate_limits set window_start = now(), count = 1 where key = p_key;
    return true;
  end if;
  if v_row.count >= p_limit then return false; end if;
  update public.rate_limits set count = count + 1 where key = p_key;
  return true;
end $$;
revoke all on function public.check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;

-- Public support form: max 5 messages per email per hour (and per IP is
-- handled by the platform). This is a DB guard, not just a client one.
create or replace function public.limit_support_tickets()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.support_tickets
      where email = new.email and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many messages from this email. Please try again later.';
  end if;
  return new;
end $$;
create trigger support_tickets_rate before insert on public.support_tickets
  for each row execute function public.limit_support_tickets();

-- ── Manual refunds (money is returned from the Opay account by the admin) ─
create or replace function public.refund_manual_payment(
  p_order_id uuid, p_actor uuid, p_amount_kobo bigint default null, p_note text default null
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_order public.orders; v_role public.user_role; v_amount bigint;
begin
  select role into v_role from public.profiles where id = p_actor;
  if v_role <> 'admin' then raise exception 'Only JOVAN can record a manual refund'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.payment_method <> 'manual_transfer' or v_order.payment_status <> 'success' then
    raise exception 'Only a paid bank-transfer order can be refunded here';
  end if;
  v_amount := least(coalesce(p_amount_kobo, v_order.total_kobo), v_order.total_kobo);
  update public.payments set status = 'refunded',
    gateway_response = left(coalesce(p_note, 'Manual refund recorded'), 300)
    where order_id = p_order_id and reference = 'MAN-' || v_order.order_number;
  update public.orders set payment_status = 'refunded', status = 'refunded' where id = p_order_id;
  perform public.send_notification(v_order.customer_id, 'refund', 'Refund recorded',
    'A refund of ' || (v_amount / 100) || ' Naira was recorded for ' || v_order.order_number || '.',
    jsonb_build_object('order_id', p_order_id));
  return v_amount;
end $$;
revoke all on function public.refund_manual_payment(uuid, uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.refund_manual_payment(uuid, uuid, bigint, text) to service_role;
