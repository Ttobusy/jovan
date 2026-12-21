-- JOVAN rebuild · 0016 · the JOVAN account now covers commission and bundles

update public.platform_settings
set value = jsonb_set(value, '{instructions}',
  '"JOVAN account for vendor commission and bundle payments. Never send customer order money here."'::jsonb, true)
where key = 'payment_details';
