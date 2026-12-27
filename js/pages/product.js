import { supabase } from '../supabase.js';
import { $, escapeHtml, initials, emptyState, toast, formatDate } from '../ui.js';
import { formatNaira } from '../money.js';
import { addToCart } from '../cart.js';
import { productCard, bindQuickAdd } from '../components.js';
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

  document.title = `${p.title} Â· ${p.vendor_name} Â· JOVAN`;
  $('#crumb').textContent = p.title;

  // Remember this product for the "Recently viewed" row.
  try {
    const key = 'jovan.recent.v1';
    const list = JSON.parse(localStorage.getItem(key) || '[]').filter((x) => x !== p.id);
    list.unshift(p.id);
    localStorage.setItem(key, JSON.stringify(list.slice(0, 12)));
  } catch { /* storage blocked */ }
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
          ${p.compare_at_kobo ? `<span class="product-compare" style="font-size:1rem">${formatNaira(p.compare_at_kobo)}</span>` : ''}</p>
        <p style="margin-top:8px">
          <span class="badge ${out ? 'badge-failed' : 'badge-paid'}">${out ? 'Out of stock' : `${p.stock} in stock`}</span>
          ${p.category_slug ? `<span class="chip">${escapeHtml(p.category_slug.replace(/-/g, ' '))}</span>` : ''}
          ${isDemo() ? '<span class="badge badge-info">Demo listing</span>' : ''}
        </p>
      </div>
      <div class="prose" style="margin:0"><p>${escapeHtml(p.description || 'No description yet. Contact the store for details.').replace(/\n/g, '<br>')}</p></div>
      <div class="cluster">
        <div class="qty" aria-label="Quantity">
          <button type="button" id="qty-minus" aria-label="Decrease quantity">âˆ’</button>
          <input id="qty" value="1" min="1" max="${Math.max(1, p.stock)}" inputmode="numeric" aria-label="Quantity">
          <button type="button" id="qty-plus" aria-label="Increase quantity">+</button>
        </div>
        <span class="small muted">Max ${Math.max(1, p.stock)}</span>
      </div>
      <div class="cluster">
        <button class="btn" id="add-to-cart" type="button" ${out ? 'disabled' : ''}>Add to cart</button>
        <button class="btn btn-secondary" id="buy-now" type="button" ${out ? 'disabled' : ''}>Buy now</button>
      </div>
      <div class="cluster">
        <button class="btn btn-ghost btn-sm" type="button" id="copy-product-link">Copy link</button>
        <a class="btn btn-ghost btn-sm" id="wa-product-link" href="#" target="_blank" rel="noopener">Share on WhatsApp</a>
      </div>
      <div class="card card-flat small muted">
        <p style="margin:0 0 6px"><strong>Payment:</strong> Paystack checkout (card, transfer, USSD). JOVAN verifies every payment before an order is marked paid.</p>
        <p style="margin:0"><strong>Delivery:</strong> arranged with the store. Keep your order number.</p>
      </div>
    </div>`;

  const item = {
    productId: p.id, title: p.title, priceKobo: Number(p.price_kobo), image: images[0] || '',
    vendorId: p.vendor_id, vendorName: p.vendor_name, vendorSlug: p.vendor_slug
  };
  const qty = () => Math.min(Math.max(Number($('#qty').value) || 1, 1), Math.max(1, p.stock));
  $('#qty-minus').addEventListener('click', () => { $('#qty').value = Math.max(1, qty() - 1); });
  $('#qty-plus').addEventListener('click', () => { $('#qty').value = Math.min(Math.max(1, p.stock), qty() + 1); });
  $('#add-to-cart').addEventListener('click', () => { addToCart(item, qty()); toast('Added to cart.', 'success'); });
  $('#buy-now').addEventListener('click', () => { addToCart(item, qty()); location.href = withDemo('cart.html'); });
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

  if (related?.length) {
    $('#related-section').hidden = false;
    $('#related-grid').innerHTML = related.map(productCard).join('');
    bindQuickAdd();
  }

  if (!isDemo()) {
    const { data: revs } = await supabase.from('reviews')
      .select('id, rating, title, body, created_at')
      .eq('product_id', p.id).eq('status', 'published')
      .order('created_at', { ascending: false }).limit(10);
    if (revs?.length) {
      const avg = revs.reduce((n, r) => n + r.rating, 0) / revs.length;
      $('#reviews-section').hidden = false;
      $('#reviews-average').textContent = `${avg.toFixed(1)} â˜… Â· ${revs.length}`;
      $('#reviews-list').innerHTML = revs.map((r) => `
        <article class="card">
          <div class="between"><strong>${'â˜…'.repeat(r.rating)}${'â˜†'.repeat(5 - r.rating)}</strong><span class="small muted">${formatDate(r.created_at)}</span></div>
          ${r.title ? `<h3 style="margin:6px 0 2px">${escapeHtml(r.title)}</h3>` : ''}
          <p class="small" style="margin:0">${escapeHtml(r.body || '')}</p>
          <p class="tiny muted" style="margin:6px 0 0">Verified buyer</p>
        </article>`).join('');
    }
  }
}
