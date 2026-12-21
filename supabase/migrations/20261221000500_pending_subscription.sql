-- JOVAN rebuild · 0015 · bundle requests need a "pending" status

alter type public.subscription_status add value if not exists 'pending';
