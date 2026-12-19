-- JOVAN rebuild · 0002 · row-level security
-- Principle: the browser gets the least it needs. Money movement, order creation,
-- payment verification and plan changes happen through the serverless API using
-- the service role. Vendors and customers read/write only their own rows.

-- ── Helpers (security definer avoids recursive RLS) ──────────────────────────
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.owns_vendor(p_vendor_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.vendors where id = p_vendor_id and owner_id = auth.uid());
$$;

create or replace function public.is_order_customer(p_order_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.orders where id = p_order_id and customer_id = auth.uid());
$$;

create or replace function public.is_order_vendor(p_order_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.order_items oi
    join public.vendors v on v.id = oi.vendor_id
    where oi.order_id = p_order_id and v.owner_id = auth.uid()
  );
$$;

grant execute on function public.is_admin(), public.owns_vendor(uuid),
  public.is_order_customer(uuid), public.is_order_vendor(uuid) to anon, authenticated;

-- ── Enable RLS everywhere ────────────────────────────────────────────────────
alter table public.profiles                enable row level security;
alter table public.platform_settings       enable row level security;
alter table public.categories              enable row level security;
alter table public.vendors                 enable row level security;
alter table public.vendor_payout_accounts  enable row level security;
alter table public.products                enable row level security;
alter table public.orders                  enable row level security;
alter table public.order_items             enable row level security;
alter table public.payments                enable row level security;
alter table public.paystack_events         enable row level security;
alter table public.payouts                 enable row level security;
alter table public.subscriptions           enable row level security;
alter table public.featured_placements     enable row level security;
alter table public.discount_codes          enable row level security;
alter table public.ai_sessions             enable row level security;
alter table public.ai_usage                enable row level security;
alter table public.storefront_versions     enable row level security;
alter table public.reviews                 enable row level security;
alter table public.store_follows           enable row level security;
alter table public.notifications           enable row level security;
alter table public.support_tickets         enable row level security;
alter table public.audit_logs              enable row level security;

-- ── profiles ────────────────────────────────────────────────────────────────
create policy profiles_select on public.profiles for select
  using (id = auth.uid() or public.is_admin());
create policy profiles_update_own on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_admin_all on public.profiles for all
  using (public.is_admin()) with check (public.is_admin());

-- ── platform_settings ───────────────────────────────────────────────────────
create policy settings_public_read on public.platform_settings for select
  using (key in ('public_site', 'pricing', 'commission_notice', 'legal_links'));
create policy settings_admin_all on public.platform_settings for all
  using (public.is_admin()) with check (public.is_admin());

-- ── categories ──────────────────────────────────────────────────────────────
create policy categories_public_read on public.categories for select using (active);
create policy categories_admin_all on public.categories for all
  using (public.is_admin()) with check (public.is_admin());

-- ── vendors ─────────────────────────────────────────────────────────────────
create policy vendors_public_read on public.vendors for select
  using (status = 'published' or owner_id = auth.uid() or public.is_admin());
create policy vendors_owner_insert on public.vendors for insert
  with check (owner_id = auth.uid());
create policy vendors_owner_update on public.vendors for update
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy vendors_owner_delete on public.vendors for delete
  using (owner_id = auth.uid() or public.is_admin());
create policy vendors_admin_all on public.vendors for all
  using (public.is_admin()) with check (public.is_admin());

-- ── payout accounts (masked metadata only) ─────────────────────────────────
create policy payout_accounts_owner on public.vendor_payout_accounts for all
  using (public.owns_vendor(vendor_id)) with check (public.owns_vendor(vendor_id));
create policy payout_accounts_admin on public.vendor_payout_accounts for all
  using (public.is_admin()) with check (public.is_admin());

-- ── products ────────────────────────────────────────────────────────────────
create policy products_public_read on public.products for select
  using (
    status = 'active' and exists (
      select 1 from public.vendors v where v.id = vendor_id and v.status = 'published'
    )
  );
create policy products_owner_read on public.products for select
  using (public.owns_vendor(vendor_id) or public.is_admin());
create policy products_owner_insert on public.products for insert
  with check (public.owns_vendor(vendor_id));
create policy products_owner_update on public.products for update
  using (public.owns_vendor(vendor_id)) with check (public.owns_vendor(vendor_id));
create policy products_owner_delete on public.products for delete
  using (public.owns_vendor(vendor_id) or public.is_admin());
create policy products_admin_all on public.products for all
  using (public.is_admin()) with check (public.is_admin());

-- ── orders (created only by the server) ────────────────────────────────────
create policy orders_customer_read on public.orders for select
  using (customer_id = auth.uid() or public.is_order_vendor(id) or public.is_admin());
create policy orders_admin_all on public.orders for all
  using (public.is_admin()) with check (public.is_admin());

-- ── order items ────────────────────────────────────────────────────────────
create policy order_items_read on public.order_items for select
  using (public.is_order_customer(order_id) or public.owns_vendor(vendor_id) or public.is_admin());
create policy order_items_vendor_update on public.order_items for update
  using (public.owns_vendor(vendor_id)) with check (public.owns_vendor(vendor_id));
create policy order_items_admin_all on public.order_items for all
  using (public.is_admin()) with check (public.is_admin());

-- ── payments / webhook inbox / payouts (private) ──────────────────────────
create policy payments_admin_read on public.payments for select using (public.is_admin());
create policy paystack_events_admin_read on public.paystack_events for select using (public.is_admin());
create policy payouts_vendor_read on public.payouts for select
  using (public.owns_vendor(vendor_id) or public.is_admin());
create policy payouts_admin_all on public.payouts for all
  using (public.is_admin()) with check (public.is_admin());

-- ── subscriptions / featured placement / discounts ────────────────────────
create policy subscriptions_vendor_read on public.subscriptions for select
  using (public.owns_vendor(vendor_id) or public.is_admin());
create policy subscriptions_admin_all on public.subscriptions for all
  using (public.is_admin()) with check (public.is_admin());

create policy featured_public_read on public.featured_placements for select
  using ((active and now() between starts_at and ends_at) or public.owns_vendor(vendor_id) or public.is_admin());
create policy featured_admin_all on public.featured_placements for all
  using (public.is_admin()) with check (public.is_admin());

create policy discounts_vendor_read on public.discount_codes for select
  using (public.owns_vendor(vendor_id) or public.is_admin());
create policy discounts_vendor_write on public.discount_codes for all
  using (public.owns_vendor(vendor_id)) with check (public.owns_vendor(vendor_id));
create policy discounts_admin_all on public.discount_codes for all
  using (public.is_admin()) with check (public.is_admin());

-- ── AI Studio ─────────────────────────────────────────────────────────────
create policy ai_sessions_vendor on public.ai_sessions for all
  using (public.owns_vendor(vendor_id)) with check (public.owns_vendor(vendor_id));
create policy ai_sessions_admin on public.ai_sessions for all
  using (public.is_admin()) with check (public.is_admin());
create policy ai_usage_vendor_read on public.ai_usage for select
  using (public.owns_vendor(vendor_id) or public.is_admin());
create policy ai_usage_admin_all on public.ai_usage for all
  using (public.is_admin()) with check (public.is_admin());

create policy versions_vendor on public.storefront_versions for all
  using (public.owns_vendor(vendor_id)) with check (public.owns_vendor(vendor_id));
create policy versions_admin_read on public.storefront_versions for select using (public.is_admin());

-- ── reviews ───────────────────────────────────────────────────────────────
create policy reviews_public_read on public.reviews for select using (status = 'published');
create policy reviews_customer_read on public.reviews for select using (customer_id = auth.uid());
create policy reviews_customer_insert on public.reviews for insert
  with check (customer_id = auth.uid());
create policy reviews_customer_update on public.reviews for update
  using (customer_id = auth.uid() and status = 'pending')
  with check (customer_id = auth.uid());
create policy reviews_admin_all on public.reviews for all
  using (public.is_admin()) with check (public.is_admin());

-- ── follows ───────────────────────────────────────────────────────────────
create policy follows_own on public.store_follows for all
  using (customer_id = auth.uid()) with check (customer_id = auth.uid());
create policy follows_admin_read on public.store_follows for select using (public.is_admin());

-- ── notifications ─────────────────────────────────────────────────────────
create policy notifications_own_read on public.notifications for select using (user_id = auth.uid());
create policy notifications_own_update on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_admin_all on public.notifications for all
  using (public.is_admin()) with check (public.is_admin());

-- ── support ───────────────────────────────────────────────────────────────
create policy support_insert on public.support_tickets for insert
  with check (user_id is null or user_id = auth.uid());
create policy support_read_own on public.support_tickets for select
  using (user_id = auth.uid() or public.is_admin());
create policy support_admin_all on public.support_tickets for all
  using (public.is_admin()) with check (public.is_admin());

-- ── audit ─────────────────────────────────────────────────────────────────
create policy audit_admin_read on public.audit_logs for select using (public.is_admin());

-- ── Public directory views (RLS still applies via security_invoker) ───────
create view public.public_vendors with (security_invoker = true) as
  select v.id, v.slug, v.name, v.tagline, v.about, v.logo_url, v.banner_url,
         v.theme, v.plan, v.featured_until, v.published_at,
         c.slug as category_slug, c.name as category_name
  from public.vendors v
  left join public.categories c on c.id = v.category_id
  where v.status = 'published';

create view public.public_products with (security_invoker = true) as
  select p.id, p.vendor_id, v.slug as vendor_slug, v.name as vendor_name,
         p.category_id, c.slug as category_slug, p.title, p.slug, p.description,
         p.price_kobo, p.compare_at_kobo, p.stock, p.images, p.created_at
  from public.products p
  join public.vendors v on v.id = p.vendor_id and v.status = 'published'
  left join public.categories c on c.id = p.category_id
  where p.status = 'active';

grant select on public.public_vendors, public.public_products to anon, authenticated;

-- ── Storage buckets ───────────────────────────────────────────────────────
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true),
       ('product-images', 'product-images', true),
       ('store-assets', 'store-assets', true)
on conflict (id) do nothing;

create policy "public read media" on storage.objects for select
  using (bucket_id in ('avatars', 'product-images', 'store-assets'));

create policy "users upload own media" on storage.objects for insert
  with check (
    bucket_id in ('avatars', 'product-images', 'store-assets')
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "users update own media" on storage.objects for update
  using ((storage.foldername(name))[1] = auth.uid()::text);

create policy "users delete own media" on storage.objects for delete
  using ((storage.foldername(name))[1] = auth.uid()::text);
