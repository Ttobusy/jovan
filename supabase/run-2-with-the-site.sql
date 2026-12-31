-- JOVAN: run this only when the updated site is live. It changes the bundle
-- lists on the Pricing and Bundles pages to describe the new tools.
begin;
do $$ begin
  if to_regclass('public.store_views') is null or to_regclass('public.platform_settings') is null then
    raise exception 'STOP: this is not the new JOVAN database, or it is missing earlier updates. Nothing was changed.';
  end if;
end $$;

-- 3. The list shown on the pricing and bundle pages (same words as js/plans.js).
update public.platform_settings set value = jsonb_set(jsonb_set(value,
  '{plans,featured,includes}', '["Your products in the Featured row at the top of the marketplace for 30 days","Your store placed first on the home page, sharing the spot with other Featured and Pro stores","Featured badge on your store","An offer bar across the top of your store, with an end date","10 AI Studio drafts a month (free stores get 5)","A results report: visitors, orders and money since your bundle started","Priority support: your messages go to the top of the list"]'::jsonb, true),
  '{plans,pro,includes}', '["Everything in Featured for the whole month, with a Pro badge","20 AI Studio drafts a month","Pin up to 4 products to the top of your store","Sales reports: best days and hours, items bought together, and items people look at but do not buy","Follow-up list: customers who have not paid yet or have not come back, with a WhatsApp message ready to send","Download your orders and customers as a spreadsheet"]'::jsonb, true)
where key = 'pricing' and value ? 'plans';

-- 4. Stores that already paid get the better list and the longer placement now.
update public.subscriptions s set benefits = p.value #> array['plans', s.plan::text, 'includes']
  from public.platform_settings p
  where p.key = 'pricing' and s.status = 'active' and p.value #> array['plans', s.plan::text, 'includes'] is not null;

commit;

select 'JOVAN update 2 is done' as result;
