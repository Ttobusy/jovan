do $$
begin
  if to_regclass('public.jovan_public_stores') is not null then
    execute 'drop policy if exists "JOVAN email verification required for store inserts" on public.jovan_public_stores';
    execute 'drop policy if exists "JOVAN email verification required for store updates" on public.jovan_public_stores';
  end if;

  if to_regclass('public.jovan_store_payment_details') is not null then
    execute 'drop policy if exists "JOVAN email verification required for payment reads" on public.jovan_store_payment_details';
    execute 'drop policy if exists "JOVAN email verification required for payment inserts" on public.jovan_store_payment_details';
    execute 'drop policy if exists "JOVAN email verification required for payment updates" on public.jovan_store_payment_details';
  end if;

  if to_regclass('public.orders') is not null then
    execute 'drop policy if exists "JOVAN email verification required for order access" on public.orders';
  end if;
end
$$;
