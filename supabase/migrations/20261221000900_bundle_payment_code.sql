-- JOVAN rebuild · 0019 · a unique payment code per bundle request
-- The payer submits it with their transfer; JOVAN matches the code to the
-- bundle record before granting access.

alter table public.subscriptions
  add column if not exists payment_code text unique;

create index if not exists subscriptions_payment_code_idx
  on public.subscriptions (payment_code) where payment_code is not null;
