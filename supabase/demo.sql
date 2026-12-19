-- JOVAN demo data (optional, for inspecting a real Supabase workspace)
--
-- 1. In Supabase Dashboard → Authentication → Users, create:
--      email:    demo.vendor@example.com
--      password: choose a strong one (confirm the email or disable confirmation locally)
-- 2. Paste this file into the SQL Editor and run it.
-- 3. Sign in on the site with that account to see Ada Ceramics, its products,
--    orders and settlements in the vendor workspace.
--
-- It never runs automatically. Remove the demo rows with the block at the end.

do $$
declare
  v_owner uuid;
  v_vendor uuid := '11111111-1111-4111-8111-111111111111';
  v_p1 uuid := 'a0000000-0000-4000-8000-000000000001';
  v_p2 uuid := 'a0000000-0000-4000-8000-000000000002';
  v_p3 uuid := 'a0000000-0000-4000-8000-000000000003';
  v_o1 uuid := 'b0000000-0000-4000-8000-000000000001';
  v_o2 uuid := 'b0000000-0000-4000-8000-000000000002';
  v_o3 uuid := 'b0000000-0000-4000-8000-000000000003';
  v_pay uuid := 'd0000000-0000-4000-8000-000000000001';
  v_cat uuid;
begin
  select id into v_owner from auth.users where email = 'demo.vendor@example.com';
  if v_owner is null then
    raise notice 'Create the user demo.vendor@example.com first, then run this again.';
    return;
  end if;

  select id into v_cat from public.categories where slug = 'home-living';

  update public.profiles set role = 'vendor', full_name = coalesce(full_name, 'Ada Okafor') where id = v_owner;

  insert into public.vendors (id, owner_id, slug, name, tagline, about, category_id, theme, status, plan, paystack_subaccount_code, delivery_fee_kobo, featured_until, published_at)
  values (v_vendor, v_owner, 'ada-ceramics', 'Ada Ceramics',
    'Hand-thrown stoneware from Abuja',
    'Small-batch mugs, bowls and vases, thrown and glazed by hand in Abuja. Every piece is food-safe and a little different.',
    v_cat, '{"preset":"paper","accent":"#a64f30","headline":"Made slowly. Loved loudly."}', 'published', 'free', 'ACCT_demo_ada', 150000, now() + interval '30 days', now())
  on conflict (id) do update set owner_id = excluded.owner_id;

  insert into public.vendor_payout_accounts (vendor_id, bank_name, account_last4, account_name)
  values (v_vendor, 'GTBank', '4821', 'Ada Okafor')
  on conflict (vendor_id) do nothing;

  insert into public.products (id, vendor_id, category_id, slug, title, description, price_kobo, compare_at_kobo, stock, status, images)
  values
    (v_p1, v_vendor, v_cat, 'speckled-stoneware-mug', 'Speckled stoneware mug', 'Holds 350ml. Dishwasher safe. Speckle varies piece by piece.', 1250000, 1500000, 12, 'active', '[]'),
    (v_p2, v_vendor, v_cat, 'serving-bowl-ash-glaze', 'Serving bowl, ash glaze', 'A generous bowl for sharing. 28cm wide.', 2400000, null, 6, 'active', '[]'),
    (v_p3, v_vendor, v_cat, 'dinner-set-for-four', 'Dinner set for four', 'Four plates, four bowls, four mugs. Made to order in two weeks.', 6800000, null, 3, 'active', '[]')
  on conflict (id) do nothing;

  insert into public.orders (id, order_number, customer_email, customer_name, customer_phone, delivery_address,
    subtotal_kobo, delivery_kobo, total_kobo, status, payment_status, created_at)
  values
    (v_o1, 'JV-DEMO-0001', 'chidi@example.com', 'Chidi Okafor', '0801 234 5678', '{"street":"12 Aminu Kano Cres","city":"Abuja","state":"FCT - Abuja"}', 2500000, 150000, 2650000, 'delivered', 'success', now() - interval '12 days'),
    (v_o2, 'JV-DEMO-0002', 'amaka@example.com', 'Amaka Nwosu', '0802 345 6789', '{"street":"4 Adeola Odeku St","city":"Lagos","state":"Lagos"}', 2400000, 150000, 2550000, 'processing', 'success', now() - interval '3 days'),
    (v_o3, 'JV-DEMO-0003', 'tunde@example.com', 'Tunde Bakare', '0803 456 7890', '{"street":"9 Oba Akran Ave","city":"Ikeja","state":"Lagos"}', 6800000, 150000, 6950000, 'shipped', 'success', now() - interval '1 day')
  on conflict (id) do nothing;

  insert into public.order_items (id, order_id, product_id, vendor_id, title_snapshot, unit_price_kobo, quantity, line_total_kobo, commission_bps, commission_kobo, vendor_net_kobo, fulfillment_status, created_at)
  values
    ('c0000000-0000-4000-8000-000000000001', v_o1, v_p1, v_vendor, 'Speckled stoneware mug', 1250000, 2, 2500000, 1200, 300000, 2200000, 'delivered', now() - interval '12 days'),
    ('c0000000-0000-4000-8000-000000000002', v_o2, v_p2, v_vendor, 'Serving bowl, ash glaze', 2400000, 1, 2400000, 1200, 288000, 2112000, 'processing', now() - interval '3 days'),
    ('c0000000-0000-4000-8000-000000000003', v_o3, v_p3, v_vendor, 'Dinner set for four', 6800000, 1, 6800000, 1200, 816000, 5984000, 'shipped', now() - interval '1 day')
  on conflict (id) do nothing;

  insert into public.payouts (id, vendor_id, amount_kobo, status, paystack_transfer_code, processed_at, period_start, period_end)
  values (v_pay, v_vendor, 2200000, 'paid', 'TRF_demo_1', now() - interval '5 days', current_date - 10, current_date - 5)
  on conflict (id) do nothing;

  raise notice 'Demo store ready: sign in as demo.vendor@example.com';
end $$;

-- To remove the demo later:
-- delete from public.vendors where id = '11111111-1111-4111-8111-111111111111';
-- (orders/items are kept for accounting; delete them by order_number JV-DEMO-% if you really want them gone)
