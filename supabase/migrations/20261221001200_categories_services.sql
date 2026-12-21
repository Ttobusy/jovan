-- JOVAN rebuild · 0022 · more categories, Others at 7%, service categories

update public.categories set commission_bps = 700 where slug = 'others';

insert into public.categories (slug, name, commission_bps, position) values
  ('groceries', 'Groceries & Foodstuff', 700, 10),
  ('health', 'Health & Wellness', 1200, 11),
  ('baby-kids', 'Baby & Kids', 1000, 12),
  ('books-stationery', 'Books & Stationery', 1000, 13),
  ('jewellery', 'Jewellery & Accessories', 1500, 14),
  ('shoes-bags', 'Shoes & Bags', 1200, 15),
  ('art', 'Art & Collectibles', 1200, 16),
  ('agriculture', 'Farm & Agriculture', 700, 17)
on conflict (slug) do nothing;

do $$ declare v_services uuid;
begin
  select id into v_services from public.categories where slug = 'services';
  insert into public.categories (slug, name, parent_id, commission_bps, position) values
    ('service-photography', 'Photography & Video', v_services, 1200, 1),
    ('service-design', 'Design & Printing', v_services, 1500, 2),
    ('service-repairs', 'Repairs & Maintenance', v_services, 1000, 3),
    ('service-tutoring', 'Tutoring & Coaching', v_services, 1000, 4),
    ('service-events', 'Events & Catering', v_services, 1500, 5),
    ('service-cleaning', 'Cleaning & Home Services', v_services, 1000, 6),
    ('service-others', 'Other service', v_services, 700, 7)
  on conflict (slug) do nothing;
end $$;

alter table public.products
  add column kind text not null default 'product' check (kind in ('product', 'service')),
  add column custom_category text;

create or replace view public.public_products with (security_invoker = true) as
  select p.id, p.vendor_id, v.slug as vendor_slug, v.name as vendor_name,
         p.category_id, c.slug as category_slug, p.title, p.slug, p.description,
         p.price_kobo, p.compare_at_kobo, p.stock, p.images, p.created_at,
         p.kind, p.custom_category
  from public.products p
  join public.vendors v on v.id = p.vendor_id and v.status = 'published'
  left join public.categories c on c.id = p.category_id
  where p.status = 'active';
