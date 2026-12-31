import { getCart, updateQty, removeFromCart, addToCart, onCartChange } from '../cart.js';
import { $, escapeHtml, emptyState } from '../ui.js';
import { formatNaira } from '../money.js';

const total = (list) => list.reduce((n, i) => n + i.priceKobo * i.qty, 0);
let undo = null;

function render() {
  const items = getCart();
  const strip = undo ? `<div class="alert between" role="status"><span>${escapeHtml(undo.title)} removed.</span><button class="btn btn-sm btn-secondary" type="button" data-undo>Put it back</button></div>` : '';
  if (!items.length) {
    $('#cart-items').innerHTML = strip + emptyState('Your cart is empty.', 'Find something made by hand in the marketplace.', '<a class="btn btn-sm" href="marketplace.html">Browse the marketplace</a>');
    $('#cart-summary').innerHTML = '<p class="muted small mb-0">Nothing to check out yet.</p>';
    return;
  }

  // One group per store: each store is paid, and delivers, on its own.
  const stores = [...new Set(items.map((i) => i.vendorId))].map((id) => items.filter((i) => i.vendorId === id));
  $('#cart-items').innerHTML = strip + stores.map((list) => `
    <section class="card cart-store">
      <h2><a href="store.html?slug=${encodeURIComponent(list[0].vendorSlug || '')}">${escapeHtml(list[0].vendorName || 'JOVAN store')}</a></h2>
      ${list.map((i) => `
        <div class="cart-row">
          ${i.image ? `<img src="${escapeHtml(i.image)}" alt="">` : '<span class="thumb"></span>'}
          <div>
            <a class="cart-title" href="product.html?id=${encodeURIComponent(i.productId)}">${escapeHtml(i.title)}</a>
            <div class="small muted">${formatNaira(i.priceKobo)} each</div>
            <div class="cluster" style="margin-top:8px">
              <div class="qty">
                <button type="button" data-step="-1" data-id="${escapeHtml(i.productId)}" aria-label="One fewer ${escapeHtml(i.title)}"${i.qty < 2 ? ' disabled' : ''}>−</button>
                <input value="${i.qty}" data-qty="${escapeHtml(i.productId)}" inputmode="numeric" aria-label="Quantity for ${escapeHtml(i.title)}">
                <button type="button" data-step="1" data-id="${escapeHtml(i.productId)}" aria-label="One more ${escapeHtml(i.title)}">+</button>
              </div>
              <button class="btn btn-sm btn-ghost" type="button" data-remove="${escapeHtml(i.productId)}">Remove</button>
            </div>
          </div>
          <strong class="money">${formatNaira(i.priceKobo * i.qty)}</strong>
        </div>`).join('')}
      ${stores.length > 1 ? `<div class="between cart-store-foot"><span>Subtotal <strong class="money">${formatNaira(total(list))}</strong></span>
        <a class="btn btn-sm" href="checkout.html?store=${encodeURIComponent(list[0].vendorId)}">Check out this store</a></div>` : ''}
    </section>`).join('');

  $('#cart-summary').innerHTML = `
    <h2>Summary</h2>
    ${stores.length > 1 ? stores.map((l) => `<div class="summary-line"><span>${escapeHtml(l[0].vendorName)}</span><span class="money">${formatNaira(total(l))}</span></div>`).join('')
      : `<div class="summary-line"><span>Subtotal</span><span class="money">${formatNaira(total(items))}</span></div>`}
    <div class="summary-line"><span>Delivery</span><span class="muted small" style="text-align:right">Added at checkout</span></div>
    <div class="summary-line summary-total"><span>Total before delivery</span><span class="money">${formatNaira(total(items))}</span></div>
    ${stores.length > 1 ? `<p class="small muted" style="margin-top:12px">Each store is paid separately, so you check out ${stores.length} times. Start with any store.</p>`
      : `<a class="btn btn-block" href="checkout.html?store=${encodeURIComponent(items[0].vendorId)}" style="margin-top:16px">Continue to checkout</a>`}
    <p class="small muted center" style="margin-top:10px">You pay the store by bank transfer. JOVAN adds no buyer surcharge.</p>`;
}

$('#cart-items').addEventListener('click', (e) => {
  const step = e.target.closest('[data-step]');
  const gone = e.target.closest('[data-remove]');
  if (step) {
    const id = step.dataset.id;
    updateQty(id, getCart().find((i) => i.productId === id).qty + Number(step.dataset.step));
    // The row was redrawn: keep the keyboard where it was.
    const again = document.querySelector(`[data-step="${step.dataset.step}"][data-id="${CSS.escape(id)}"]`);
    (again?.disabled ? again.parentElement.querySelector('input') : again)?.focus();
  } else if (gone) {
    undo = getCart().find((i) => i.productId === gone.dataset.remove);
    removeFromCart(gone.dataset.remove);
    document.querySelector('[data-undo]')?.focus();
  } else if (e.target.closest('[data-undo]')) {
    const item = undo; undo = null;
    addToCart(item, item.qty);
  }
});
$('#cart-items').addEventListener('change', (e) => {
  if (e.target.dataset.qty) updateQty(e.target.dataset.qty, Math.max(1, Math.trunc(Number(e.target.value)) || 1));
});
render();
onCartChange(render);
