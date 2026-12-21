-- JOVAN rebuild · 0017 · payment proofs for bundles and commission,
-- the HADASSAH account name, and admin review notes.

update public.platform_settings
set value = jsonb_set(
  jsonb_set(value, '{account_name}', '"HADASSAH"'::jsonb, true),
  '{instructions}',
  '"JOVAN account (account name HADASSAH) for vendor commission and bundle payments. Put your order or bundle reference in the narration. Never send customer order money here."'::jsonb,
  true)
where key = 'payment_details';

alter table public.subscriptions
  add column if not exists submitted_proof_path text;
alter table public.commission_charges
  add column if not exists submitted_proof_path text;

-- Payment proof access: the uploader, the parties to the order, and admins.
create or replace function public.can_view_payment_proof(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_order uuid;
begin
  if public.is_admin() then return true; end if;
  if split_part(p_name, '/', 1) = auth.uid()::text then return true; end if;
  begin v_order := split_part(p_name, '/', 2)::uuid; exception when others then return false; end;
  return exists (
    select 1 from public.orders o
    where o.id = v_order
      and (o.customer_id = auth.uid()
        or exists (select 1 from public.order_items oi join public.vendors v on v.id = oi.vendor_id
                   where oi.order_id = o.id and v.owner_id = auth.uid()))
  );
end $$;
