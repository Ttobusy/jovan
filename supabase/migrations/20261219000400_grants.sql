-- JOVAN rebuild · 0004 · API role grants
-- RLS decides WHICH ROWS a role may see. These grants decide whether the role
-- may touch the table at all. Both are required. Least privilege:
--   anon          → public catalog reads + contact form
--   authenticated → own account/store/orders per RLS
--   service_role  → the server (bypasses RLS)

grant usage on schema public to anon, authenticated, service_role;

-- Public visitors
grant select on public.categories, public.vendors, public.products,
  public.reviews, public.featured_placements, public.platform_settings to anon;
grant insert on public.support_tickets to anon; -- policy forces user_id null
grant select on public.public_vendors, public.public_products to anon;

-- Signed-in users
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.vendors to authenticated;
grant select, insert, update on public.vendor_payout_accounts to authenticated;
grant select, insert, update, delete on public.products to authenticated;
grant select on public.orders to authenticated;
grant select, update on public.order_items to authenticated;
grant select on public.payments, public.paystack_events, public.payouts,
  public.subscriptions, public.featured_placements, public.ai_usage,
  public.audit_logs, public.platform_settings, public.categories to authenticated;
grant select, insert, update, delete on public.discount_codes,
  public.ai_sessions, public.storefront_versions, public.store_follows to authenticated;
grant select, insert, update on public.reviews to authenticated;
grant select, update on public.notifications to authenticated;
grant select, insert on public.support_tickets to authenticated;
grant select on public.public_vendors, public.public_products, public.vendor_earnings to authenticated;

-- The server (service role). Vercel functions use this.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Future objects created by the owner should still be usable by the server.
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
