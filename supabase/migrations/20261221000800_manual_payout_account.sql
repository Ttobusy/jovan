-- JOVAN rebuild · 0018 · manual vendor settlements: keep the bank account

alter table public.vendor_payout_accounts
  add column if not exists account_number text
  check (account_number is null or account_number ~ '^[0-9]{10,11}$');
