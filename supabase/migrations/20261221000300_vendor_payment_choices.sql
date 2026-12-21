-- JOVAN rebuild · 0013 · vendors choose which payment methods they accept

alter table public.vendors
  add column accept_card boolean not null default true,
  add column accept_transfer boolean not null default true;

comment on column public.vendors.accept_card is 'Vendor accepts card payments (needs a Paystack subaccount).';
comment on column public.vendors.accept_transfer is 'Vendor accepts direct bank transfers (needs customer payment details).';
