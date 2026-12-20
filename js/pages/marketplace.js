import { supabase } from '../supabase.js';
import { $, escapeHtml, emptyState } from '../ui.js';
import { productCard, storeCard, skeletons, bindQuickAdd } from '../components.js';
import { isDemo, DEMO_VENDORS, DEMO_PRODUCTS } from '../demo-data.js';
import { currentUser } from '../auth.js';
import { parseNairaInput } from '../money.js';

const params = new URLSearchParams(location.search);
const demo = isDemo();
let query = params.get('q') || '';
let category = params.get('category') || '';
let sort = 'new';
let page = 0;
const PAGE = 24;

$('#search-input').value = query;
bindQuickAdd();

$('#search-form').addEventListener('submit', (e) => {
  e.preventDefault();
  query = $('#search-input').value.trim();
  refresh(true);
});
$('#sort').addEventListener('change', () => { sort = $('#sort').value; refresh(true); });
$('#load-more').addEventListener('click', () => { page += 1; loadProducts(false); });
$('#apply-filters').addEventListener('click', () => refresh(true));
['#min-price', '#max-price'].forEach((sel) => $(sel).addEventListener('keydown', (e) => { if (e.key === 'Enter') refresh(true); }));
$('#in-stock').addEventListener('change', () => refresh(true));

loadFollowing();

async function loadFollowing() {
  if (!supabase || demo) return;
  const me = await currentUser().catch(() => null);
  if (!me) return;
  const { data: follows } = await supabase.from('store_follows').select('vendor_id').eq('customer_id', me.user.id);
  const ids = (follows || []).map((f) => f.vendor_id);
  if (!ids.length) return;
  const { data: vendors } = await supabase.from('public_vendors').select('*').in('id', ids);
  if (!vendors?.length) return;
  $('#following-row').hidden = false;
  $('#following-stores').innerHTML = vendors.map(storeCard).join('');
}

function refresh(reset) {
  if (demo) return paintDemo();
  page = 0;
  return loadProducts(reset);
}

// ── Demo mode ─────────────────────────────────────────────────────────────
function paintDemo() {
  const cats = [...new Map(DEMO_PRODUCTS.map((p) => [p.category_slug, p.category_slug])).keys()];
  const names = { 'home-living': 'Home & Living', fashion: 'Fashion & Style', 'food-drinks': 'Food & Drinks' };
  $('#category-filters').innerHTML = [''].concat(cats).map((c) =>
    `<button class="chip${c === category ? ' active' : ''}" type="button" data-demo-cat="${escapeHtml(c)}" aria-pressed="${c === category}">${escapeHtml(c ? names[c] || c : 'All')}</button>`).join('');
  document.querySelectorAll('[data-demo-cat]').forEach((b) => b.addEventListener('click', () => { category = b.dataset.demoCat; paintDemo(); }));

  let list = DEMO_PRODUCTS.filter((p) => !category || p.category_slug === category);
  if (query) list = list.filter((p) => p.title.toLowerCase().includes(query.toLowerCase()));
  if (sort === 'price-asc') list.sort((a, b) => a.price_kobo - b.price_kobo);
  else if (sort === 'price-desc') list.sort((a, b) => b.price_kobo - a.price_kobo);

  $('#product-grid').innerHTML = list.length
    ? list.map(productCard).join('')
    : emptyState('Nothing matches in the demo.', 'Try another search or category.');
  $('#result-count').textContent = `${list.length} demo product${list.length === 1 ? '' : 's'}${query ? ` for “${query}”` : ''}`;
  $('#load-more').hidden = true;
  $('#store-grid').innerHTML = DEMO_VENDORS.map(storeCard).join('');
}

// ── Live mode ────────────────────────────────────────────────────────────
async function loadCategories() {
  const { data } = await supabase.from('categories').select('slug, name').eq('active', true).order('position');
  const all = [{ slug: '', name: 'All' }, ...(data || [])];
  $('#category-filters').innerHTML = all.map((c) =>
    `<button class="chip${c.slug === category ? ' active' : ''}" type="button" data-cat="${escapeHtml(c.slug)}" aria-pressed="${c.slug === category}">${escapeHtml(c.name)}</button>`).join('');
  document.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => {
    category = b.dataset.cat;
    document.querySelectorAll('[data-cat]').forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    refresh(true);
  }));
}

async function loadProducts(reset) {
  if (reset) $('#product-grid').innerHTML = skeletons(8);
  let q = supabase.from('public_products').select('*', { count: 'exact' }).range(page * PAGE, page * PAGE + PAGE - 1);
  if (query) q = q.ilike('title', `%${query.replace(/[%_]/g, '')}%`);
  if (category) q = q.eq('category_slug', category);
  const min = parseNairaInput($('#min-price').value);
  const max = parseNairaInput($('#max-price').value);
  if (min !== null) q = q.gte('price_kobo', min);
  if (max !== null) q = q.lte('price_kobo', max);
  if ($('#in-stock').checked) q = q.gt('stock', 0);
  q = sort === 'price-asc' ? q.order('price_kobo', { ascending: true })
    : sort === 'price-desc' ? q.order('price_kobo', { ascending: false })
    : q.order('created_at', { ascending: false });

  const { data, count, error } = await q;
  if (error) {
    $('#product-grid').innerHTML = emptyState('We could not reach the marketplace.', 'Check your connection and try again.')
      + '<p class="center"><button class="btn btn-sm btn-secondary" type="button" data-retry>Try again</button></p>';
    $('#result-count').textContent = 'Listings could not be refreshed.';
    document.querySelector('[data-retry]')?.addEventListener('click', () => loadProducts(true));
    return;
  }
  const html = (data || []).map(productCard).join('');
  if (reset) $('#product-grid').innerHTML = html;
  else $('#product-grid').insertAdjacentHTML('beforeend', html);

  const shown = page * PAGE + (data?.length || 0);
  $('#result-count').textContent = count === 0
    ? 'No products match yet.'
    : `${count} product${count === 1 ? '' : 's'}${query ? ` for “${query}”` : ''}`;
  $('#load-more').hidden = shown >= (count || 0);
  if (reset && !data?.length) $('#product-grid').innerHTML = emptyState('Nothing here yet.', 'Try another search, or browse all stores below.');
}

async function loadStores() {
  const { data } = await supabase.from('public_vendors').select('*')
    .order('featured_until', { ascending: false, nullsFirst: false }).limit(12);
  $('#store-grid').innerHTML = data?.length
    ? data.map(storeCard).join('')
    : emptyState('No stores are published yet.', 'Be the first to open a store on JOVAN.', '<a class="btn btn-sm" href="auth.html?mode=signup&role=vendor">Start a store</a>');
}

if (demo) paintDemo();
else {
  $('#product-grid').innerHTML = skeletons(8);
  loadCategories();
  loadProducts(true);
  loadStores();
}
