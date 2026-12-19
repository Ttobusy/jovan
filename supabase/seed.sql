-- JOVAN rebuild · seed data
-- Safe to re-run. Rates and plan prices are starting assumptions the owner can
-- change from the admin console (see ASSUMPTIONS.md).

insert into public.categories (slug, name, commission_bps, position) values
  ('fashion',      'Fashion & Style',      1200, 1),
  ('beauty',       'Beauty & Care',        1500, 2),
  ('electronics',  'Electronics',           700, 3),
  ('home-living',  'Home & Living',        1200, 4),
  ('food-drinks',  'Food & Drinks',        1000, 5),
  ('crafts',       'Arts & Crafts',        1000, 6),
  ('digital',      'Digital Goods',        2000, 7),
  ('services',     'Services',             1500, 8),
  ('others',       'Everything Else',      1500, 9)
on conflict (slug) do nothing;

insert into public.platform_settings (key, value) values
  ('public_site', jsonb_build_object(
     'name', 'JOVAN',
     'tagline', 'Make your work easy to buy.',
     'domain', 'https://jovanon.vercel.app',
     'support_email', 'orjijenickstar@gmail.com',
     'country', 'NG',
     'currency', 'NGN',
     '_note', 'Owner values - update if the domain or support email changes.'
  )),
  ('pricing', jsonb_build_object(
     'currency', 'NGN',
     'commission_range_bps', jsonb_build_array(700, 2200),
     'ai_studio_monthly_kobo', 950000,
     'plans', jsonb_build_object(
        'pro', jsonb_build_object(
          'price_kobo', 1250000, 'period', 'month',
          'includes', jsonb_build_array('AI Studio', 'Advanced analytics', 'Priority support', '20 AI credits / month')
        ),
        'featured', jsonb_build_object(
          'price_kobo', 500000, 'period', '30 days',
          'includes', jsonb_build_array('Featured badge', 'Home page placement', 'Marketplace boost')
        )
     ),
     'payout_release_days', 7
  )),
  ('commission_notice', jsonb_build_object(
     'text', 'Commission is charged on successful, verified sales only. Paystack processing fees are separate and are not charged to the buyer.'
  )),
  ('legal_links', jsonb_build_object(
     'terms', '/terms.html', 'privacy', '/privacy.html', 'refunds', '/refunds.html',
     'vendor_agreement', '/vendor-agreement.html', 'acceptable_use', '/acceptable-use.html',
     'buyer_protection', '/buyer-protection.html', 'cookies', '/cookies.html'
  ))
on conflict (key) do nothing;
