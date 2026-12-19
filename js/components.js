// Reusable storefront fragments.
import { escapeHtml, initials } from './ui.js';
import { formatNaira } from './money.js';
import { addToCart } from './cart.js';
import { toast } from './ui.js';
import { withDemo } from './demo-data.js';

export function productCard(p) {
  const img = p.images?.[0];
  const stock = Number(p.stock ?? 0);
  return `
  <article class="product-card">
    <a class="product-media" href="${withDemo(`product.html?id=${encodeURIComponent(p.id)}`)}" aria-label="${escapeHtml(p.title)}">
      ${img ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(p.title)}" loading="lazy" width="400" height="500">` : `<span class="ph" aria-hidden="true">${escapeHtml(initials(p.title))}</span>`}
    </a>
    <div class="product-body">
      <a class="product-title" href="${withDemo(`product.html?id=${encodeURIComponent(p.id)}`)}">${escapeHtml(p.title)}</a>
      <a class="product-vendor" href="${withDemo(`store.html?slug=${encodeURIComponent(p.vendor_slug)}`)}">${escapeHtml(p.vendor_name)}</a>
      <div class="between" style="margin-top:auto;gap:8px">
        <span class="product-price">${formatNaira(p.price_kobo)}${p.compare_at_kobo ? `<span class="product-compare">${formatNaira(p.compare_at_kobo)}</span>` : ''}</span>
        <button class="btn btn-sm btn-secondary" type="button"
          data-add
          data-id="${escapeHtml(p.id)}" data-title="${escapeHtml(p.title)}"
          data-price="${p.price_kobo}" data-image="${escapeHtml(img || '')}"
          data-vendor-id="${escapeHtml(p.vendor_id)}" data-vendor-name="${escapeHtml(p.vendor_name)}"
          data-vendor-slug="${escapeHtml(p.vendor_slug)}"
          ${stock < 1 ? 'disabled title="Out of stock"' : ''}>${stock < 1 ? 'Sold out' : 'Add'}</button>
      </div>
    </div>
  </article>`;
}

export function storeCard(v) {
  return `
  <a class="store-card" href="${withDemo(`store.html?slug=${encodeURIComponent(v.slug)}`)}">
    <span class="store-avatar">${v.logo_url ? `<img src="${escapeHtml(v.logo_url)}" alt="" loading="lazy">` : escapeHtml(initials(v.name))}</span>
    <span>
      <h3>${escapeHtml(v.name)} ${v.featured_until && new Date(v.featured_until) > new Date() ? '<span class="badge badge-featured">Featured</span>' : ''}</h3>
      <p>${escapeHtml(v.tagline || v.category_name || 'Independent store on JOVAN')}</p>
    </span>
  </a>`;
}

export function skeletons(n = 8) {
  return Array.from({ length: n }, () => `
    <div class="product-card" aria-hidden="true">
      <div class="skeleton" style="aspect-ratio:4/5"></div>
      <div style="padding:12px" class="stack">
        <div class="skeleton" style="height:14px;width:80%"></div>
        <div class="skeleton" style="height:12px;width:50%"></div>
      </div>
    </div>`).join('');
}

/** One delegated handler for every [data-add] quick-add button. */
export function bindQuickAdd() {
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-add]');
    if (!btn) return;
    addToCart({
      productId: btn.dataset.id,
      title: btn.dataset.title,
      priceKobo: Number(btn.dataset.price),
      image: btn.dataset.image,
      vendorId: btn.dataset.vendorId,
      vendorName: btn.dataset.vendorName,
      vendorSlug: btn.dataset.vendorSlug
    }, 1);
    toast('Added to cart.', 'success');
  });
}
