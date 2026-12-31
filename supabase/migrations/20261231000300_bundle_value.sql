-- JOVAN rebuild · bundles worth their price.

-- 1. A new store cannot give itself a paid plan. (The old guard only covered
--    changes to a store that already existed.) If its owner already has an
--    active bundle, the store starts with it.
create or replace function public.vendors_plan_on_create()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_plan public.plan_tier; v_end timestamptz;
begin
  if auth.uid() is not null and not public.is_admin() then
    new.plan := 'free'; new.featured_until := null;
    new.commission_override_bps := null; new.paystack_subaccount_code := null;
  end if;
  select plan, current_period_end into v_plan, v_end from public.subscriptions
    where account_id = new.owner_id and status = 'active' and current_period_end > now()
    order by current_period_end desc limit 1;
  if found then new.plan := v_plan; new.featured_until := v_end; end if;
  return new;
end $$;
drop trigger if exists vendors_plan_on_create on public.vendors;
create trigger vendors_plan_on_create before insert on public.vendors
  for each row execute function public.vendors_plan_on_create();

-- 2. Pro is placed for its whole month, not 14 days.
create or replace function public.activate_subscription(p_id uuid, p_actor uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v public.subscriptions; v_end timestamptz; v_owner uuid; v_role public.user_role;
begin
  select role into v_role from public.profiles where id = p_actor;
  if v_role is distinct from 'admin' then raise exception 'Only JOVAN can activate a bundle'; end if;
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

  update public.vendors set plan = v.plan, featured_until = greatest(coalesce(featured_until, now()), v_end)
    where owner_id = v_owner;

  perform public.send_notification(v_owner, 'bundle', 'Your ' || v.plan || ' bundle is active',
    'Your benefits are on until ' || to_char(v_end, 'DD Mon YYYY') || '.',
    jsonb_build_object('subscription_id', p_id));
end $$;
revoke all on function public.activate_subscription(uuid, uuid) from public, anon, authenticated;
grant execute on function public.activate_subscription(uuid, uuid) to service_role;

-- 3. The list shown on the pricing and bundle pages (same words as js/plans.js).
update public.platform_settings set value = jsonb_set(jsonb_set(value,
  '{plans,featured,includes}', '["Your products in the Featured row at the top of the marketplace for 30 days","Your store placed first on the home page, sharing the spot with other Featured and Pro stores","Featured badge on your store","An offer bar across the top of your store, with an end date","10 AI Studio drafts a month (free stores get 5)","A results report: visitors, orders and money since your bundle started","Priority support: your messages go to the top of the list"]'::jsonb, true),
  '{plans,pro,includes}', '["Everything in Featured for the whole month, with a Pro badge","20 AI Studio drafts a month","Pin up to 4 products to the top of your store","Sales reports: best days and hours, items bought together, and items people look at but do not buy","Follow-up list: customers who have not paid yet or have not come back, with a WhatsApp message ready to send","Download your orders and customers as a spreadsheet"]'::jsonb, true)
where key = 'pricing' and value ? 'plans';

-- 4. Stores that already paid get the better list and the longer placement now.
update public.subscriptions s set benefits = p.value #> array['plans', s.plan::text, 'includes']
  from public.platform_settings p
  where p.key = 'pricing' and s.status = 'active' and p.value #> array['plans', s.plan::text, 'includes'] is not null;
update public.vendors v set featured_until = greatest(coalesce(v.featured_until, now()), s.current_period_end)
  from public.subscriptions s
  where s.status = 'active' and s.current_period_end > now() and (s.account_id = v.owner_id or s.vendor_id = v.id);

-- 5. A customer can open a store. The guard on roles also stopped the site's own
--    step that turns a customer into a vendor. A role may change only when it
--    matches whether the account owns a store; admin is never reachable this way.
create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() and new.role is distinct from old.role then
    if not (old.role in ('customer', 'vendor') and new.role in ('customer', 'vendor')
        and (new.role = 'vendor') = exists (select 1 from public.vendors where owner_id = new.id)) then
      raise exception 'Account role cannot be changed here';
    end if;
  end if;
  return new;
end $$;
