-- JOVAN rebuild · 0010 · commission payment submissions
-- The Opay account is JOVAN's commission account only. Vendors see it when
-- they have commission due and record the transfer they made.

alter table public.commission_charges
  add column submitted_at timestamptz,
  add column submitted_reference text,
  add column submitted_note text;

create index if not exists commission_charges_vendor_status_idx
  on public.commission_charges (vendor_id, status, created_at desc);
