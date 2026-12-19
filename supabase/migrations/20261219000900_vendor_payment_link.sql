-- JOVAN rebuild · 0009 · optional vendor payment link
-- Lets a vendor paste a payment page link (e.g. a Paystack payment page made in
-- the Paystack dashboard) without any API keys. Customers pay there and still
-- submit a reference + proof that the vendor confirms.

alter table public.vendor_payment_accounts
  add column payment_link text
  check (payment_link is null or payment_link ~ '^https://[^[:space:]]{4,300}$');
