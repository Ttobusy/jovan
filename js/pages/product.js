import { supabase } from '../supabase.js';
import { $, escapeHtml, initials, emptyState, toast, formatDate } from '../ui.js';
import { formatNaira } from '../money.js';
import { addToCart } from '../cart.js';
import { productCard, bindQuickAdd } from '../components.js';
import { countVisit } from '../links.js';
import { initSaved, recentIds, saved } from '../saved.js';
import { fetchDelivery, deliveryText } from '../delivery.js';
import { isDemo, withDemo, DEMO_PRODUCTS } from '../demo-data.js';

let id = new URLSearchParams(location.search).get('id');
const root = $('#product-root');

if (!id && isDemo()) id = DEMO_PRODUCTS[0].id;
if (!id) {
  root.innerHTML = emptyState('No product selected.', 'Browse the marketplace to find something.', '<a class="btn btn-sm" href="marketplace.html">Browse products</a>');
} else {
  init();
}

async function init() {
  let p;
  let related;

  if (isDemo()) {
    p = DEMO_PRODUCTS.find((x) => x.id === id);
    related = DEMO_PRODUCTS.filter((x) => x.vendor_id === p?.vendor_id && x.id !== id).slice(0, 4);
  } else {
    const { data, error } = await supabase.from('public_products').select('*').eq('id', id).maybeSingle();
    if (error) p = null; else p = data;
    if (p) {
      const res = await supabase.from('public_products').select('*').eq('vendor_id', p.vendor_id).neq('id', p.id).limit(4);
      related = res.data;
    }
  }

  if (!p) {
    root.innerHTML = emptyState('This product is not available.', 'It may have been unlisted. Try the store or marketplace.', '<a class="btn btn-sm" href="marketplace.html">Back to marketplace</a>');
    return;
  }

  document.title = `${p.title} - ${p.vendor_name} - JOVAN`;
  $('#crumb').textContent = p.title;

  // Remember this product for the "Recently viewed" row.
  try {
    const key = 'jovan.recent.v1';
    const list = JSON.parse(localStorage.getItem(key) || '[]').filter((x) => x !== p.id);
    list.unshift(p.id);
    localStorage.setItem(key, JSON.stringify(list.slice(0, 12)));
  } catch { /* storage blocked */ }
  const before = recentIds().filter((x) => x !== p.id).slice(0, 8);
  const off = Number(p.compare_at_kobo) > Number(p.price_kobo) ? Math.round((1 - p.price_kobo / p.compare_at_kobo) * 100) : 0;
  const service = p.kind === 'service';
  const images = Array.isArray(p.images) ? p.images.filter(Boolean) : [];
  const out = Number(p.stock) < 1;

  root.innerHTML = `
    <div class="product-gallery stack">
      <div class="product-media" style="border-radius:var(--r-md);border:1px solid var(--line);aspect-ratio:1">
        ${images[0] ? `<img id="main-image" src="${escapeHtml(images[0])}" alt="${escapeHtml(p.title)}">` : `<span class="ph" style="position:static;font-size:4rem">${escapeHtml(initials(p.title))}</span>`}
      </div>
      ${images.length > 1 ? `<div class="cluster">${images.map((src, i) => `<button type="button" class="icon-btn" data-thumb="${escapeHtml(src)}" aria-label="Image ${i + 1}" style="width:56px;height:56px;overflow:hidden;padding:0"><img src="${escapeHtml(src)}" alt="" style="width:100%;height:100%;object-fit:cover"></button>`).join('')}</div>` : ''}
    </div>
    <div class="stack">
      <div>
        <a class="product-vendor" href="${withDemo(`store.html?slug=${encodeURIComponent(p.vendor_slug)}`)}">${escapeHtml(p.vendor_name)}</a>
        <h1 style="margin:6px 0 12px">${escapeHtml(p.title)}</h1>
        <p style="margin:0"><span class="money" style="font-size:1.5rem">${formatNaira(p.price_kobo)}</span>
          ${p.compare_at_kobo ? `<span class="product-compare" style="font-size:1rem">${formatNaira(p.compare_at_kobo)}</span>` : ''}${off ? ` <span class="badge badge-paid">${off}% off</span>` : ''}</p>
        <p class="small" id="rating-line" style="margin:8px 0 0" hidden></p>
        <p style="margin-top:8px">
          <span class="badge ${out ? 'badge-failed' : 'badge-paid'}">${out ? 'Out of stock' : service ? 'Available' : p.stock <= 5 ? `Only ${p.stock} left` : `${p.stock} in stock`}</span>
          ${p.category_slug ? `<span class="chip">${escapeHtml(p.category_slug.replace(/-/g, ' '))}</span>` : ''}
          ${isDemo() ? '<span class="badge badge-info">Demo listing</span>' : ''}
        </p>
      </div>
      <div class="prose" style="margin:0"><p>${escapeHtml(p.description || 'No description yet. Contact the store for details.').replace(/\n/g, '<br>')}</p></div>
      <div class="cluster">
        <div class="qty" aria-label="Quantity">
          <button type="button" id="qty-minus" aria-label="Decrease quantity">-</button>
          <input id="qty" value="1" min="1" max="${Math.max(1, p.stock)}" inputmode="numeric" aria-label="Quantity">
          <button type="button" id="qty-plus" aria-label="Increase quantity">+</button>
        </div>
        <span class="small muted">Max ${Math.max(1, p.stock)}</span>
      </div>
      <div class="cluster" id="buy-row">
        <button class="btn" id="add-to-cart" type="button" ${out ? 'disabled' : ''}>Add to cart</button>
        <button class="btn btn-secondary" id="buy-now" type="button" ${out ? 'disabled' : ''}>Buy now</button>
      </div>
      <div class="cluster">
        <button class="btn btn-ghost btn-sm" type="button" data-save="${escapeHtml(p.id)}" data-price="${p.price_kobo}" aria-pressed="${saved.has(p.id)}" aria-label="${saved.has(p.id) ? 'Remove from saved' : 'Save'} ${escapeHtml(p.title)}">${saved.has(p.id) ? '♥ Saved' : '♡ Save'}</button>
        <button class="btn btn-ghost btn-sm" type="button" data-compare="${escapeHtml(p.id)}" aria-pressed="false">Compare</button>
        <a class="btn btn-ghost btn-sm" data-compare-link href="compare.html" hidden></a>
        <button class="btn btn-ghost btn-sm" type="button" id="copy-product-link">Copy link</button>
        <a class="btn btn-ghost btn-sm" id="wa-product-link" href="#" target="_blank" rel="noopener">Share on WhatsApp</a>
      </div>
      <dl class="facts">
        <div><dt>Delivery</dt><dd id="delivery-line">…</dd></div>
        <div><dt>Payment</dt><dd>Bank transfer to the store, with a proof code</dd></div>
        <div><dt>Before it counts as paid</dt><dd>The store checks its account</dd></div>
      </dl>
    </div>`;

  const item = {
    productId: p.id, title: p.title, priceKobo: Number(p.price_kobo), image: images[0] || '',
    vendorId: p.vendor_id, vendorName: p.vendor_name, vendorSlug: p.vendor_slug
  };
  const qty = () => Math.min(Math.max(Number($('#qty').value) || 1, 1), Math.max(1, p.stock));
  $('#qty-minus').addEventListener('click', () => { $('#qty').value = Math.max(1, qty() - 1); });
  $('#qty-plus').addEventListener('click', () => { $('#qty').value = Math.min(Math.max(1, p.stock), qty() + 1); });
  $('#add-to-cart').addEventListener('click', () => { addToCart(item, qty()); toast('Added to cart.', 'success'); });
  $('#buy-now').addEventListener('click', () => { addToCart(item, qty()); location.href = `checkout.html?store=${encodeURIComponent(p.vendor_id)}`; });
  try { localStorage.setItem('jovan.resume', JSON.stringify({ label: p.title, href: 'product.html?id=' + encodeURIComponent(p.id), kind: 'product', at: Date.now() })); } catch {}
  const productUrl = new URL('product.html?id=' + encodeURIComponent(p.id), location.href).toString();
  const wa = $('#wa-product-link');
  if (wa) wa.href = 'https://wa.me/?text=' + encodeURIComponent('Check this out on JOVAN: ' + p.title + ' - ' + productUrl);
  $('#copy-product-link')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(productUrl); toast('Link copied.', 'success'); }
    catch { window.prompt('Copy this link:', productUrl); }
  });
  document.querySelectorAll('[data-thumb]').forEach((b) => b.addEventListener('click', () => {
    const img = $('#main-image'); if (img) img.src = b.dataset.thumb;
  }));

  fetchDelivery([p.vendor_id]).then((v) => { $('#delivery-line').textContent = service ? 'Agreed with the store' : deliveryText(v[p.vendor_id]); });
  countVisit(p.vendor_id, p.id);
  initSaved(); bindQuickAdd();

  // On phones the price and button stay in reach once the main ones scroll away.
  if (!out) {
    const bar = document.createElement('div');
    bar.className = 'buy-bar'; bar.hidden = true;
    bar.innerHTML = `<span><strong class="money">${formatNaira(p.price_kobo)}</strong><span class="small muted">${escapeHtml(p.title)}</span></span><button class="btn" type="button">Add to cart</button>`;
    bar.querySelector('button').addEventListener('click', () => $('#add-to-cart').click());
    document.body.append(bar);
    new IntersectionObserver(([e]) => { bar.hidden = e.isIntersecting || e.boundingClientRect.top > 0; }).observe($('#buy-row'));
  }

  if (before.length && supabase) {
    supabase.from('public_products').select('*').in('id', before).then(({ data }) => {
      const seen = before.map((x) => data?.find((y) => y.id === x)).filter(Boolean);
      if (!seen.length) return;
      $('#recent-section').hidden = false;
      $('#recent-grid').innerHTML = seen.map((x) => productCard(x)).join('');
    });
  }

  if (related?.length) {
    $('#related-section').hidden = false;
    $('#related-grid').innerHTML = related.map((x) => productCard(x)).join('');
  }

  if (!isDemo()) {
    const { data: revs } = await supabase.from('reviews')
      .select('id, rating, title, body, created_at')
      .eq('product_id', p.id).eq('status', 'published')
      .order('created_at', { ascending: false }).limit(10);
    if (revs?.length) {
      const avg = revs.reduce((n, r) => n + r.rating, 0) / revs.length;
      $('#reviews-section').hidden = false;
      $('#reviews-average').textContent = `★ ${avg.toFixed(1)} from ${revs.length} review${revs.length === 1 ? '' : 's'}`;
      $('#rating-line').hidden = false;
      $('#rating-line').innerHTML = `<a href="#reviews-section">★ ${avg.toFixed(1)} · ${revs.length} review${revs.length === 1 ? '' : 's'}</a>`;
      $('#reviews-list').innerHTML = revs.map((r) => `
        <article class="card">
          <div class="between"><strong class="stars" role="img" aria-label="${r.rating} out of 5">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</strong><span class="small muted">${formatDate(r.created_at)}</span></div>
          ${r.title ? `<h3 style="margin:6px 0 2px">${escapeHtml(r.title)}</h3>` : ''}
          <p class="small" style="margin:0">${escapeHtml(r.body || '')}</p>
          <p class="tiny muted" style="margin:6px 0 0">Verified buyer</p>
        </article>`).join('');
    }
  }
}
