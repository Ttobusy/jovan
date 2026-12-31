import { getCart, removeFromCart, clearCart } from '../cart.js';
import { api } from '../api.js';
import { requireUser } from '../auth.js';
import { $, escapeHtml, setBusy, toast } from '../ui.js';
import { formatNaira } from '../money.js';
import { supabase } from '../supabase.js';

const STATES = ['Abia','Adamawa','Akwa Ibom','Anambra','Bauchi','Bayelsa','Benue','Borno','Cross River','Delta','Ebonyi','Edo','Ekiti','Enugu','FCT - Abuja','Gombe','Imo','Jigawa','Kaduna','Kano','Katsina','Kebbi','Kogi','Kwara','Lagos','Nasarawa','Niger','Ogun','Ondo','Osun','Oyo','Plateau','Rivers','Sokoto','Taraba','Yobe','Zamfara'];
$('#co-state').innerHTML = '<option value="">Choose a state</option>' + STATES.map((s) => `<option>${s}</option>`).join('');

const ADDRESS_KEY = 'jovan.address.v1';
const FIELDS = ['name', 'phone', 'street', 'city', 'state', 'landmark'];
const params = new URLSearchParams(location.search);
const me = await requireUser();

// One order pays one store, so a mixed cart is checked out store by store.
const all = getCart();
const storeId = params.get('store') && all.some((i) => i.vendorId === params.get('store')) ? params.get('store') : all[0]?.vendorId;
const items = all.filter((i) => i.vendorId === storeId);
const others = [...new Set(all.filter((i) => i.vendorId !== storeId).map((i) => i.vendorName))];
const storeName = items[0]?.vendorName || 'the store';
let quote = null;
let account = null;

if (me) start();

async function start() {
  const reference = params.get('reference');
  if (reference && params.get('status') === 'return') return verifyReturn(reference);
  if (!items.length) return location.replace('cart.html');

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(ADDRESS_KEY) || '{}'); } catch { /* storage blocked */ }
  for (const f of FIELDS) if (saved[f]) $(`#co-${f}`).value = saved[f];
  $('#co-remember').checked = Boolean(saved.street);
  $('#co-name').value ||= me.profile?.full_name || '';
  $('#co-phone').value ||= me.profile?.phone || '';
  $('#co-email').value = me.user.email || '';

  summary();
  $('#checkout-form').addEventListener('submit', placeOrder);
  $('#co-discount-apply').addEventListener('click', () => refreshQuote(true));
  $('#co-discount').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); refreshQuote(true); } });
  await Promise.all([refreshQuote(false), loadMethod()]);
}

async function loadMethod() {
  const [{ data: acct, error }, { data: flags }] = await Promise.all([
    supabase.from('vendor_payment_accounts').select('bank_name, account_number, account_name, hold_minutes').eq('vendor_id', storeId).eq('active', true).maybeSingle(),
    supabase.from('vendors').select('accept_transfer').eq('id', storeId).maybeSingle()
  ]);
  account = acct && flags?.accept_transfer !== false ? acct : null;
  const box = $('#pay-method');
  if (error) {
    box.innerHTML = '<div class="alert alert-warn">The payment method did not load. <button class="btn btn-sm btn-secondary" type="button" id="method-retry">Try again</button></div>';
    $('#method-retry').addEventListener('click', loadMethod);
    return;
  }
  if (!account) {
    box.innerHTML = `<div class="alert alert-warn">${escapeHtml(storeName)} has not set up a payment method yet, so it cannot take orders. Your cart is kept.</div>`;
    $('#place-order-note').textContent = 'Ask the store to set up a payment method.';
    return;
  }
  const mins = account.hold_minutes;
  box.innerHTML = `
    <div class="method-card">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5 12 5l8 4.500M5 9.500h14M6.500 10v6.500M10 10v6.500M14 10v6.500M17.500 10v6.500M4.500 19h15"/></svg>
      <div><strong>Bank transfer to ${escapeHtml(storeName)}</strong>
        <span class="small muted">${escapeHtml(account.bank_name)} account ending ${escapeHtml(account.account_number.slice(-4))}</span></div>
    </div>
    <ol class="method-steps">
      <li>Place the order. Your items are held for ${mins % 60 ? `${mins} minutes` : `${mins / 60} hour${mins === 60 ? '' : 's'}`}.</li>
      <li>Transfer the total with your proof code in the narration.</li>
      <li>Upload the screenshot. The store checks its account and confirms.</li>
    </ol>`;
  $('#place-order').disabled = false;
  $('#place-order-note').textContent = 'Do not send money yet. The full account number and your proof code come next.';
}

async function refreshQuote(fromCode) {
  const btn = $('#co-discount-apply');
  const note = $('#co-discount-note');
  const code = $('#co-discount').value.trim();
  if (fromCode && !code && !quote?.discount_ok) { note.textContent = 'Type a code first.'; note.className = 'hint'; return; }
  if (fromCode) setBusy(btn, true, 'Checking…');
  try {
    quote = await api('/api/payments?action=quote', { method: 'POST', body: { items: items.map((i) => ({ product_id: i.productId, quantity: i.qty })), discount_code: code || null } });
    note.textContent = quote.discount_ok ? `${code.toUpperCase()} takes off ${formatNaira(quote.discount_kobo)}.` : quote.discount_message;
    note.className = quote.discount_ok ? 'hint is-good' : quote.discount_message ? 'error-text' : 'hint';
  } catch (err) {
    quote = null; // the server still works out the total when the order is placed
    if (fromCode) { note.textContent = err.message; note.className = 'error-text'; }
  }
  if (fromCode) setBusy(btn, false);
  summary();
}

function summary() {
  const price = (i) => (quote?.lines.find((l) => l.product_id === i.productId)?.price_kobo ?? i.priceKobo) * i.qty;
  const problem = (i) => quote?.problems.find((p) => p.product_id === i.productId)?.message;
  const row = (label, value, cls = '') => `<div class="summary-line ${cls}"><span>${label}</span><span class="money">${value}</span></div>`;
  const sub = items.reduce((n, i) => n + price(i), 0);
  $('#checkout-summary').innerHTML = `
    <h2>Order from ${escapeHtml(storeName)}</h2>
    ${items.map((i) => `<div class="co-item">
      ${i.image ? `<img src="${escapeHtml(i.image)}" alt="" loading="lazy">` : '<span class="thumb"></span>'}
      <span>${escapeHtml(i.title)} <span class="muted">× ${i.qty}</span>${problem(i) ? `<span class="error-text">${escapeHtml(problem(i))}</span>` : ''}</span>
      <span class="money">${formatNaira(price(i))}</span></div>`).join('')}
    ${row('Subtotal', formatNaira(quote ? quote.subtotal_kobo : sub))}
    ${quote ? row('Delivery', quote.delivery_kobo ? formatNaira(quote.delivery_kobo) : 'Free') : row('Delivery', '<span class="muted small">Added when you place the order</span>')}
    ${quote?.discount_kobo ? row('Discount', '−' + formatNaira(quote.discount_kobo)) : ''}
    ${row(quote ? 'Total to transfer' : 'Total before delivery', formatNaira(quote ? quote.total_kobo : sub), 'summary-total')}
    ${quote?.free_delivery_gap_kobo ? `<p class="small muted">Add ${formatNaira(quote.free_delivery_gap_kobo)} more from this store for free delivery.</p>` : ''}
    ${others.length ? `<p class="small muted">Items from ${escapeHtml(others.join(', '))} stay in your cart. Each store is paid separately.</p>` : ''}
    <a class="small" href="cart.html">Change the cart</a>`;
}

async function verifyReturn(reference) {
  $('#checkout-layout').hidden = true;
  $('#checkout-return').innerHTML = '<div class="card center" style="margin-block:24px"><span class="spinner"></span><p>Confirming your payment…</p></div>';
  const show = (cls, text) => {
    $('#checkout-return').innerHTML = `<div class="alert ${cls}">${escapeHtml(text)}</div><p><a class="btn btn-secondary" href="account.html">Go to my orders</a></p>`;
  };
  try {
    const result = await api(`/api/payments?action=verify&reference=${encodeURIComponent(reference)}`);
    if (result.status === 'success') { clearCart(); location.replace(`order.html?id=${encodeURIComponent(result.order_id)}&paid=1`); }
    else show('alert-warn', `Payment status: ${result.status}. If you were charged, it will be confirmed automatically - check your order in your account.`);
  } catch (err) { show('alert-danger', err.message); }
}

async function placeOrder(e) {
  e.preventDefault();
  const btn = $('#place-order');
  const alertBox = $('#checkout-alert');
  const value = Object.fromEntries(FIELDS.map((f) => [f, $(`#co-${f}`).value.trim()]));
  alertBox.hidden = true;
  if (!account) return;

  setBusy(btn, true, 'Placing order…');
  try {
    const result = await api('/api/payments?action=initiate-vendor-direct', { method: 'POST', body: {
      items: items.map((i) => ({ product_id: i.productId, quantity: i.qty })),
      name: value.name, phone: value.phone,
      address: { street: value.street, city: value.city, state: value.state, landmark: value.landmark },
      notes: $('#co-notes').value.trim(),
      discount_code: $('#co-discount').value.trim() || null
    } });
    try {
      if ($('#co-remember').checked) localStorage.setItem(ADDRESS_KEY, JSON.stringify(value));
      else localStorage.removeItem(ADDRESS_KEY);
    } catch { /* storage blocked */ }
    items.forEach((i) => removeFromCart(i.productId));
    location.href = `order.html?id=${encodeURIComponent(result.order_id)}&pay=1`;
  } catch (err) {
    alertBox.hidden = false;
    alertBox.textContent = err.message;
    alertBox.scrollIntoView({ block: 'center', behavior: 'smooth' });
    toast(err.message, 'error');
    setBusy(btn, false);
  }
}
