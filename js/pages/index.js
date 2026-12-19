import { supabase } from '../supabase.js';
import { $, emptyState } from '../ui.js';
import { storeCard, productCard, bindQuickAdd } from '../components.js';
import { isDemo, DEMO_VENDORS, DEMO_PRODUCTS } from '../demo-data.js';

// Motion is always on. There is no toggle and no animations page.
// The only gate is the visitor's own prefers-reduced-motion setting (CSS).
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (!reduce && 'IntersectionObserver' in window) {
  document.documentElement.classList.add('motion-ready');
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) { entry.target.classList.add('in-view'); io.unobserve(entry.target); }
    }
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  document.querySelectorAll('[data-reveal]').forEach((el) => io.observe(el));
} else {
  document.querySelectorAll('[data-reveal]').forEach((el) => el.classList.add('in-view'));
}

bindQuickAdd();

function paintStores(stores) {
  $('#home-stores').innerHTML = stores?.length
    ? stores.map(storeCard).join('')
    : emptyState('The first stores are opening.', 'Yours could be next.', '<a class="btn btn-sm" href="auth.html?mode=signup&role=vendor">Open a store</a>');
}

function paintProducts(products) {
  $('#home-products').innerHTML = products?.length
    ? products.map(productCard).join('')
    : emptyState('No listings yet.', 'Products appear here as soon as stores publish them.', '<a class="btn btn-sm" href="marketplace.html">Visit the marketplace</a>');
}

function paintRange(rates) {
  if (!rates?.length) return;
  const lo = Math.min(...rates), hi = Math.max(...rates);
  const pct = (bps) => (bps / 100).toFixed(bps % 100 === 0 ? 0 : 1);
  $('#commission-range').textContent = `${pct(lo)}–${pct(hi)}%`;
}

if (isDemo()) {
  paintStores(DEMO_VENDORS);
  paintProducts(DEMO_PRODUCTS);
  paintRange([700, 2200]);
} else if (!supabase) {
  const note = (what) => emptyState(`Connect Supabase to show ${what}.`, 'Add your project URL and anon key to js/env.js, apply the migrations, then reload (see README).');
  $('#home-stores').innerHTML = note('stores');
  $('#home-products').innerHTML = note('products');
} else {
  const [{ data: stores }, { data: products }, { data: cats }] = await Promise.all([
    supabase.from('public_vendors').select('*').order('featured_until', { ascending: false, nullsFirst: false }).limit(3),
    supabase.from('public_products').select('*').order('created_at', { ascending: false }).limit(8),
    supabase.from('categories').select('commission_bps').eq('active', true)
  ]);
  paintStores(stores);
  paintProducts(products);
  paintRange(cats?.map((c) => c.commission_bps));
}
