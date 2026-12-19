import { getCart, updateQty, removeFromCart, onCartChange, cartTotal } from '../cart.js';
import { $, escapeHtml, emptyState, toast } from '../ui.js';
import { formatNaira } from '../money.js';

function render() {
  const items = getCart();
  if (!items.length) {
    $('#cart-items').innerHTML = emptyState('Your cart is empty.', 'Find something made by hand in the marketplace.', '<a class="btn btn-sm" href="marketplace.html">Browse the marketplace</a>');
    $('#cart-summary').innerHTML = '<p class="muted small">Nothing to check out yet.</p>';
    return;
  }

  $('#cart-items').innerHTML = `<div class="card">${items.map((i) => `
    <div class="cart-row">
      ${i.image ? `<img src="${escapeHtml(i.image)}" alt="">` : '<span class="thumb"></span>'}
      <div>
        <a href="product.html?id=${encodeURIComponent(i.productId)}" style="color:var(--ink);font-weight:600;text-decoration:none">${escapeHtml(i.title)}</a>
        <div class="small muted">${escapeHtml(i.vendorName || 'JOVAN store')}</div>
        <div class="cluster" style="margin-top:8px">
          <div class="qty">
            <button type="button" data-minus="${escapeHtml(i.productId)}" aria-label="Decrease quantity">−</button>
            <input value="${i.qty}" data-qty="${escapeHtml(i.productId)}" inputmode="numeric" aria-label="Quantity for ${escapeHtml(i.title)}">
            <button type="button" data-plus="${escapeHtml(i.productId)}" aria-label="Increase quantity">+</button>
          </div>
          <button class="btn btn-sm btn-ghost" type="button" data-remove="${escapeHtml(i.productId)}">Remove</button>
        </div>
      </div>
      <strong class="money">${formatNaira(i.priceKobo * i.qty)}</strong>
    </div>`).join('')}</div>`;

  const subtotal = cartTotal();
  $('#cart-summary').innerHTML = `
    <h2 style="font-size:1.2rem">Summary</h2>
    <div class="summary-line"><span>Subtotal</span><span class="money">${formatNaira(subtotal)}</span></div>
    <div class="summary-line"><span>Delivery</span><span class="muted small">Calculated by each store at checkout</span></div>
    <div class="summary-line summary-total"><span>Total before delivery</span><span class="money">${formatNaira(subtotal)}</span></div>
    <a class="btn btn-block" href="checkout.html" style="margin-top:16px">Continue to checkout</a>
    <p class="small muted center" style="margin-top:10px">Paystack handles payment. JOVAN adds no buyer surcharge.</p>`;

  document.querySelectorAll('[data-minus]').forEach((b) => b.addEventListener('click', () => {
    const item = getCart().find((i) => i.productId === b.dataset.minus);
    updateQty(b.dataset.minus, Math.max(1, item.qty - 1));
  }));
  document.querySelectorAll('[data-plus]').forEach((b) => b.addEventListener('click', () => {
    const item = getCart().find((i) => i.productId === b.dataset.plus);
    updateQty(b.dataset.plus, item.qty + 1);
  }));
  document.querySelectorAll('[data-qty]').forEach((input) => input.addEventListener('change', () => {
    updateQty(input.dataset.qty, Math.max(1, Number(input.value) || 1));
  }));
  document.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => {
    removeFromCart(b.dataset.remove);
    toast('Removed from cart.');
  }));
}

render();
onCartChange(render);
