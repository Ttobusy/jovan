import { supabase } from '../supabase.js';
import { $, escapeHtml, initials, emptyState } from '../ui.js';
import { formatNaira } from '../money.js';
import { bindQuickAdd } from '../components.js';
import { compareIds, initSaved, setCompare } from '../saved.js';
import { fetchDelivery, deliveryText } from '../delivery.js';

const root = $('#compare-root');
initSaved(); bindQuickAdd();
draw();

async function draw() {
  const ids = compareIds();
  if (!ids.length || !supabase) {
    root.innerHTML = emptyState('Nothing to compare yet.', 'Open a product and choose Compare. You can line up four at a time.', '<a class="btn btn-sm" href="marketplace.html">Browse the marketplace</a>');
    return;
  }
  const [{ data, error }, { data: ratings }] = await Promise.all([
    supabase.from('public_products').select('*').in('id', ids),
    supabase.from('product_ratings').select('product_id, average, count').in('product_id', ids)
  ]);
  if (error) { root.innerHTML = emptyState('The products could not be loaded.', 'Check your connection and reload the page.'); return; }
  const items = ids.map((id) => data.find((p) => p.id === id)).filter(Boolean);
  ids.filter((id) => !items.some((p) => p.id === id)).forEach((id) => setCompare(id, false)); // no longer on sale
  if (!items.length) return draw();
  const fees = await fetchDelivery(items.map((p) => p.vendor_id));
  const low = Math.min(...items.map((p) => Number(p.price_kobo)));
  const row = (name, cell) => `<tr><th scope="row">${name}</th>${items.map((p) => `<td>${cell(p)}</td>`).join('')}</tr>`;
  const stars = (p) => (ratings || []).find((r) => r.product_id === p.id);
  root.innerHTML = `<div class="table-wrap" tabindex="0" role="region" aria-label="Comparison"><table class="compare">
    <thead><tr><td></td>${items.map((p) => `<th scope="col">
      <a href="product.html?id=${encodeURIComponent(p.id)}"><span class="compare-media">${p.images?.[0] ? `<img src="${escapeHtml(p.images[0])}" alt="">` : escapeHtml(initials(p.title))}</span>${escapeHtml(p.title)}</a></th>`).join('')}</tr></thead>
    <tbody>
      ${row('Price', (p) => `<strong>${formatNaira(p.price_kobo)}</strong>${items.length > 1 && Number(p.price_kobo) === low ? ' <span class="badge badge-paid">Lowest here</span>' : ''}`)}
      ${row('Delivery', (p) => escapeHtml(deliveryText(fees[p.vendor_id], 'full')))}
      ${row('Store', (p) => `<a href="store.html?slug=${encodeURIComponent(p.vendor_slug)}">${escapeHtml(p.vendor_name)}</a>`)}
      ${row('Reviews', (p) => (stars(p) ? `★ ${stars(p).average} (${stars(p).count})` : 'None yet'))}
      ${row('Stock', (p) => (p.kind === 'service' ? 'Service' : Number(p.stock) > 0 ? `${Number(p.stock)} left` : 'Sold out'))}
      ${row('About', (p) => `<span class="small">${escapeHtml((p.description || 'No description yet.').slice(0, 220))}</span>`)}
      <tr><td></td>${items.map((p) => `<td><div class="cluster">
        <button class="btn btn-sm" type="button" data-add data-id="${escapeHtml(p.id)}" data-title="${escapeHtml(p.title)}" data-price="${p.price_kobo}" data-image="${escapeHtml(p.images?.[0] || '')}" data-vendor-id="${escapeHtml(p.vendor_id)}" data-vendor-name="${escapeHtml(p.vendor_name)}" data-vendor-slug="${escapeHtml(p.vendor_slug)}" ${Number(p.stock) < 1 ? 'disabled' : ''}>Add to cart</button>
        <button class="btn btn-sm btn-ghost" type="button" data-drop="${escapeHtml(p.id)}">Remove</button></div></td>`).join('')}</tr>
    </tbody></table></div>`;
  root.querySelectorAll('[data-drop]').forEach((b) => b.addEventListener('click', () => { setCompare(b.dataset.drop, false); draw(); }));
}
