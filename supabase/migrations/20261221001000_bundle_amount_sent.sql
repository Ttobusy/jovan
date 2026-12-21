-- JOVAN rebuild · 0020 · record what the payer says they sent, so JOVAN can
-- spot under/over-payment before granting a bundle.

alter table public.subscriptions
  add column if not exists submitted_amount_kobo bigint
  check (submitted_amount_kobo is null or submitted_amount_kobo >= 0);
