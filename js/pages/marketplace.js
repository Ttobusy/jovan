import { supabase } from '../supabase.js';
import { pinFirst, rotateDaily } from '../plans.js';
import { $, escapeHtml, emptyState, debounce, toast } from '../ui.js';
import { productCard, shopCard, skeletons, bindQuickAdd } from '../components.js';
import { initSaved, saved } from '../saved.js';
import { parseNairaInput, formatNaira } from '../money.js';

const params = new URLSearchParams(location.search);
let query = params.get('q') || '';
let category = params.get('category') || '';
let sort = 'new';
let minKobo = null;
let maxKobo = null;
let inStock = false;
let page = 0;
let totalCount = 0;
const PAGE = 24;
const RECENT_KEY = 'jovan.recent.v1';

let me = null;

function readLocal(key) {
  try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
bindQuickAdd();
initSaved().then((user) => { me = user; if (me) loadRows().then(loadRecentlyViewed); }); // products never wait for the sign-in check
bindSearch();
bindFilters();
bindFollows();

await Promise.all([loadCategories(), loadProducts(true), loadRows().then(loadRecentlyViewed)]);

// ── Data helpers ────────────────────────────────────────────────────────
async function ratingsFor(ids) {
  if (!supabase || !ids.length) return {};
  const { data } = await supabase.from('product_ratings').select('product_id, average, count').in('product_id', ids);
  return Object.fromEntries((data || []).map((r) => [r.product_id, r]));
}

async function paintCards(products, container) {
  const ratings = await ratingsFor(products.map((p) => p.id));
  container.innerHTML = products.map((p) => productCard(p, { saved: saved.has(p.id), rating: ratings[p.id] })).join('');
}

// ── Categories ─────────────────────────────────────────────────────────
async function loadCategories() {
  if (!supabase) return;
  const { data } = await supabase.from('categories').select('slug, name, parent_id').eq('active', true).order('position');
  const all = [{ slug: '', name: 'All' }, ...(data || []).sort((a, b) => Boolean(a.parent_id) - Boolean(b.parent_id))];
  $('#category-filters').innerHTML = all.map((c) =>
    `<button class="chip${c.slug === category ? ' active' : ''}" type="button" data-cat="${escapeHtml(c.slug)}" aria-pressed="${c.slug === category}">${escapeHtml(c.name)}</button>`).join('');
  document.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => {
    category = b.dataset.cat;
    document.querySelectorAll('[data-cat]').forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    loadProducts(true);
  }));
}

// ── Product grid ───────────────────────────────────────────────────────
async function loadProducts(reset) {
  if (!supabase) {
    $('#product-grid').innerHTML = emptyState('The marketplace is not connected yet.', 'See README to connect Supabase.', '');
    return;
  }
  if (reset) { page = 0; $('#product-grid').innerHTML = skeletons(8); }

  let q = supabase.from('public_products').select('*', { count: 'exact' }).range(page * PAGE, page * PAGE + PAGE - 1);
  if (query) q = q.ilike('title', `%${query.replace(/[%_]/g, '')}%`);
  if (category) q = q.eq('category_slug', category);
  if (minKobo !== null) q = q.gte('price_kobo', minKobo);
  if (maxKobo !== null) q = q.lte('price_kobo', maxKobo);
  if (inStock) q = q.gt('stock', 0);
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

  totalCount = count || 0;
  if (reset) {
    if (!data?.length) {
      $('#product-grid').innerHTML = emptyState(
        query || category || minKobo !== null || maxKobo !== null || inStock ? 'Nothing matches yet.' : 'The first products are on their way.',
        query || category || minKobo !== null || maxKobo !== null || inStock
          ? 'Try another search or clear the filters.'
          : 'Invite a vendor to open a store, or open yours.',
        '<a class="btn btn-sm" href="auth.html?mode=signup&role=vendor">Open a store</a>');
    } else {
      await paintCards(data || [], $('#product-grid'));
    }
  } else if (data?.length) {
    const ratings = await ratingsFor(data.map((p) => p.id));
    $('#product-grid').insertAdjacentHTML('beforeend', data.map((p) => productCard(p, { saved: saved.has(p.id), rating: ratings[p.id] })).join(''));
  }

  $('#result-count').textContent = totalCount
    ? `${totalCount} product${totalCount === 1 ? '' : 's'}${query ? ` for “${query}”` : ''}${category ? ` in ${category.replace(/-/g, ' ')}` : ''}`
    : (query ? `No products for “${query}”.` : minKobo !== null || maxKobo !== null || inStock ? 'No products match these filters.' : 'No products yet.');
  $('#load-more').hidden = (page + 1) * PAGE >= totalCount;
  if (!$('#load-more').hidden) $('#load-more').onclick = () => { page += 1; loadProducts(false); };
}

// ── Home rows ──────────────────────────────────────────────────────────
function row(title, cardsHtml, moreHref) {
  if (!cardsHtml) return '';
  return `<section class="market-row-block">
    <div class="between"><h2>${escapeHtml(title)}</h2>${moreHref ? `<a class="small" href="${moreHref}">See all →</a>` : ''}</div>
    <div class="market-row">${cardsHtml}</div>
  </section>`;
}

async function loadRows() {
  const root = $('#market-rows');
  if (!root.children.length) root.innerHTML = `<div class="market-row-block"><div class="skeleton" style="height:22px;width:160px;margin-bottom:10px"></div><div class="market-row">${'<div class="skeleton" style="min-width:180px;aspect-ratio:4/5;border-radius:12px"></div>'.repeat(4)}</div></div>`;
  if (!supabase) { root.innerHTML = ''; return; }

  const [{ data: fresh }, { data: ranked }] = await Promise.all([
    supabase.from('public_products').select('*').order('created_at', { ascending: false }).limit(8),
    supabase.from('public_vendors').select('*').order('featured_until', { ascending: false, nullsFirst: false }).limit(30)
  ]);
  const paid = rotateDaily((ranked || []).filter((v) => v.featured_until && new Date(v.featured_until) > new Date()));
  const vendors = [...paid, ...(ranked || []).filter((v) => !paid.includes(v))].slice(0, 8);

  // Featured and Pro stores take turns: one product from each, then a second from each.
  const featuredWrap = document.createElement('div');
  if (paid.length) {
    const { data: pool } = await supabase.from('public_products').select('*').in('vendor_id', paid.map((v) => v.id)).gt('stock', 0)
      .order('created_at', { ascending: false }).limit(200);
    const lists = paid.map((v) => pinFirst(v, (pool || []).filter((p) => p.vendor_id === v.id)));
    const picks = [];
    for (let i = 0; i < 4 && picks.length < 8; i++) for (const l of lists) if (l[i] && picks.length < 8) picks.push(l[i]);
    if (picks.length) await paintCards(picks, featuredWrap);
  }

  let vendorPhotos = {};
  const vendorIds = (vendors || []).map((v) => v.id);
  if (vendorIds.length) {
    const { data: photos } = await supabase.from('public_products').select('id, vendor_id, title, images')
      .in('vendor_id', vendorIds).order('created_at', { ascending: false }).limit(300);
    for (const p of photos || []) (vendorPhotos[p.vendor_id] ||= []).push(p);
  }

  const freshWrap = document.createElement('div');
  if (fresh?.length) await paintCards(fresh, freshWrap);
  const shopsHtml = (vendors || []).map((v) => shopCard(v, vendorPhotos[v.id] || [])).join('');

  let followingHtml = '';
  if (me) {
    const { data: follows } = await supabase.from('store_follows').select('vendor_id').eq('customer_id', me.user.id);
    const ids = (follows || []).map((f) => f.vendor_id);
    if (ids.length) {
      const { data: followed } = await supabase.from('public_products').select('*').in('vendor_id', ids)
        .order('created_at', { ascending: false }).limit(8);
      if (followed?.length) {
        const wrap = document.createElement('div');
        await paintCards(followed, wrap);
        followingHtml = row('From shops you follow', wrap.innerHTML, 'marketplace.html');
      }
    }
  }

  root.innerHTML =
    row('Featured', featuredWrap.innerHTML, null) +
    row('New on JOVAN', freshWrap.innerHTML, 'marketplace.html') +
    row('Shops to follow', shopsHtml, 'marketplace.html') +
    followingHtml;
}

async function loadRecentlyViewed() {
  const ids = readLocal(RECENT_KEY).slice(0, 10);
  if (!ids.length || !supabase) return;
  const { data } = await supabase.from('public_products').select('*').in('id', ids);
  if (!data?.length) return;
  const ordered = ids.map((id) => data.find((p) => p.id === id)).filter(Boolean);
  const wrap = document.createElement('div');
  await paintCards(ordered, wrap);
  $('#market-rows').insertAdjacentHTML('beforeend', row('Recently viewed', wrap.innerHTML, null));
}

// ── Search suggestions ────────────────────────────────────────────────
function bindSearch() {
  $('#search-input').value = query;
  $('#search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    query = $('#search-input').value.trim();
    hideSuggestions();
    loadProducts(true);
    document.getElementById('grid-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  const input = $('#search-input');
  const box = $('#search-suggestions');
  const run = debounce(async () => {
    const q = input.value.trim().replace(/[%_]/g, '');
    if (q.length < 2 || !supabase) return hideSuggestions();
    const [{ data: products }, { data: shops }] = await Promise.all([
      supabase.from('public_products').select('id, title, price_kobo, images, vendor_name').ilike('title', `%${q}%`).limit(5),
      supabase.from('public_vendors').select('id, slug, name, logo_url').ilike('name', `%${q}%`).limit(4)
    ]);
    if (!products?.length && !shops?.length) {
      box.innerHTML = `<p class="small muted" style="padding:8px 10px">No matches for “${escapeHtml(q)}”.</p>`;
    } else {
      box.innerHTML =
        (products?.length ? `<div class="sugg-group"><span class="sugg-label">Products</span>${products.map((p) => `
          <a class="sugg" role="option" href="product.html?id=${encodeURIComponent(p.id)}">
            ${p.images?.[0] ? `<img src="${escapeHtml(p.images[0])}" alt="">` : '<span class="sugg-ph"></span>'}
            <span style="flex:1;min-width:0"><strong>${escapeHtml(p.title)}</strong><span class="tiny muted" style="display:block">${escapeHtml(p.vendor_name || '')}</span></span>
            <span class="small money">${formatNaira(p.price_kobo)}</span>
</a>`).join('')}</div>` : '') +
        (shops?.length ? `<div class="sugg-group"><span class="sugg-label">Shops</span>${shops.map((s) => `
          <a class="sugg" role="option" href="store.html?slug=${encodeURIComponent(s.slug)}">
            ${s.logo_url ? `<img src="${escapeHtml(s.logo_url)}" alt="">` : '<span class="sugg-ph"></span>'}
            <span style="flex:1"><strong>${escapeHtml(s.name)}</strong><span class="tiny muted" style="display:block">Shop</span></span>
</a>`).join('')}</div>` : '');
    }
    box.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }, 260);

  input.addEventListener('input', run);
  input.addEventListener('focus', () => { if (input.value.trim().length >= 2) run(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideSuggestions(); });
  document.addEventListener('click', (e) => { if (!e.target.closest('.market-search')) hideSuggestions(); });
}

function hideSuggestions() {
  const box = $('#search-suggestions');
  if (!box) return;
  box.hidden = true;
  $('#search-input')?.setAttribute('aria-expanded', 'false');
}

// ── Filters ────────────────────────────────────────────────────────────
function bindFilters() {
  $('#toggle-filters').addEventListener('click', () => {
    const rowEl = $('#filter-row');
    rowEl.hidden = !rowEl.hidden;
    $('#toggle-filters').setAttribute('aria-expanded', String(!rowEl.hidden));
  });
  const apply = () => {
    minKobo = parseNairaInput($('#min-price').value);
    maxKobo = parseNairaInput($('#max-price').value);
    inStock = $('#in-stock').checked;
    loadProducts(true);
  };
  $('#apply-filters').addEventListener('click', apply);
  ['#min-price', '#max-price'].forEach((sel) => $(sel).addEventListener('keydown', (e) => { if (e.key === 'Enter') apply(); }));
  $('#in-stock').addEventListener('change', apply);
  $('#clear-filters').addEventListener('click', () => {
    $('#min-price').value = ''; $('#max-price').value = ''; $('#in-stock').checked = false;
    minKobo = null; maxKobo = null; inStock = false;
    loadProducts(true);
  });
  $('#sort').addEventListener('change', () => { sort = $('#sort').value; loadProducts(true); });
}

// ── Follow buttons on shop cards ──────────────────────────────────────
function bindFollows() {
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-follow]');
    if (!btn) return;
    e.preventDefault();
    if (!me) {
      location.href = `auth.html?next=${encodeURIComponent('marketplace.html')}`;
      return;
    }
    const id = btn.dataset.follow;
    const on = btn.getAttribute('aria-pressed') !== 'true';
    btn.disabled = true;
    const result = on
      ? await supabase.from('store_follows').insert({ customer_id: me.user.id, vendor_id: id })
      : await supabase.from('store_follows').delete().eq('customer_id', me.user.id).eq('vendor_id', id);
    btn.disabled = false;
    if (result.error) return toast(result.error.message, 'error');
    document.querySelectorAll(`[data-follow="${CSS.escape(id)}"]`).forEach((b) => {
      b.setAttribute('aria-pressed', String(on));
      b.textContent = on ? 'Following' : 'Follow';
    });
  });
}
  // Gift finder (uses real filters)
  const giftBtn = document.getElementById('gift-go');
  const giftCat = document.getElementById('gift-cat');
  const giftBudget = document.getElementById('gift-budget');
  const giftNote = document.getElementById('gift-note');
  const syncGiftCats = () => {
    if (!giftCat || giftCat.options.length > 1) return;
    document.querySelectorAll('#category-filters [data-cat]').forEach((btn) => {
      const opt = document.createElement('option');
      opt.value = btn.dataset.cat || '';
      opt.textContent = btn.textContent || '';
      giftCat.append(opt);
    });
  };
  setTimeout(syncGiftCats, 800);
  giftBtn?.addEventListener('click', () => {
    syncGiftCats();
    const max = Number(giftBudget?.value || 0);
    if ($('#max-price')) $('#max-price').value = max ? String(max) : '';
    if ($('#min-price')) $('#min-price').value = '';
    minKobo = null;
    maxKobo = max ? max * 100 : null;
    const cat = giftCat?.value || '';
    if (giftNote) giftNote.textContent = max ? `Showing items up to ₦${max.toLocaleString('en-NG')}.` : 'Showing all prices.';
    $('#product-grid').scrollIntoView({ block: 'start', behavior: 'smooth' });
    if (cat) {
      const chip = document.querySelector(`#category-filters [data-cat="${CSS.escape(cat)}"]`);
      chip?.click();
      return;
    }
    category = '';
    document.querySelectorAll('#category-filters [data-cat]').forEach((b) => b.classList.toggle('active', !b.dataset.cat));
    loadProducts(true);
  });
