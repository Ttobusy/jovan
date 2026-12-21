-- JOVAN rebuild · 0012 · allow 11-digit wallet account numbers
-- NUBAN bank accounts are 10 digits, but mobile-money wallets (Opay, Moniepoint)
-- often use the 11-digit phone number as the account number.

alter table public.vendor_payment_accounts
  drop constraint if exists vendor_payment_accounts_account_number_check;
alter table public.vendor_payment_accounts
  add constraint vendor_payment_accounts_account_number_check
  check (account_number ~ '^[0-9]{10,11}$');
