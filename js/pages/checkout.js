import { getCart, clearCart, cartTotal } from '../cart.js';
import { api } from '../api.js';
import { requireUser } from '../auth.js';
import { $, escapeHtml, setBusy, toast } from '../ui.js';
import { formatNaira } from '../money.js';
import { fetchPaymentDetails, paymentDetailsHtml } from '../payment-details.js';

const STATES = ['Abia','Adamawa','Akwa Ibom','Anambra','Bauchi','Bayelsa','Benue','Borno','Cross River','Delta','Ebonyi','Edo','Ekiti','Enugu','FCT - Abuja','Gombe','Imo','Jigawa','Kaduna','Kano','Katsina','Kebbi','Kogi','Kwara','Lagos','Nasarawa','Niger','Ogun','Ondo','Osun','Oyo','Plateau','Rivers','Sokoto','Taraba','Yobe','Zamfara'];
$('#co-state').innerHTML = '<option value="">Choose a state</option>' + STATES.map((s) => `<option>${s}</option>`).join('');

const me = await requireUser();
if (me) {
  const items = getCart();
  const params = new URLSearchParams(location.search);
  const reference = params.get('reference');

  if (reference && params.get('status') === 'return') {
    await verifyReturn(reference);
  } else if (!items.length) {
    location.replace('cart.html');
  } else {
    $('#co-name').value = me.profile?.full_name || '';
    $('#co-phone').value = me.profile?.phone || '';
    $('#co-email').value = me.user.email || '';
    $('#checkout-summary').innerHTML = `
      <h2 style="font-size:1.2rem">Order summary</h2>
      ${items.map((i) => `<div class="summary-line"><span>${escapeHtml(i.title)} × ${i.qty}</span><span class="money">${formatNaira(i.priceKobo * i.qty)}</span></div>`).join('')}
      <div class="summary-line"><span>Delivery</span><span class="muted small">Added by the store</span></div>
      <div class="summary-line summary-total"><span>Subtotal</span><span class="money">${formatNaira(cartTotal())}</span></div>`;

    const details = await fetchPaymentDetails();
    $('#pay-details').innerHTML = paymentDetailsHtml(details, { heading: 'Transfer to this account' });

    const pub = window.JOVAN_ENV?.PAYSTACK_PUBLIC_KEY || '';
    const paystackConfigured = Boolean(pub && !pub.includes('xxx'));
    $('#paystack-option').hidden = !paystackConfigured;

    document.querySelectorAll('input[name="pay-method"]').forEach((radio) => radio.addEventListener('change', () => {
      const manual = document.querySelector('input[name="pay-method"]:checked')?.value !== 'paystack';
      $('#place-order').textContent = manual ? 'Place order' : 'Place order and pay';
      $('#place-order-note').textContent = manual
        ? 'You will see the account to transfer to, then confirm on the order page.'
        : 'You will be sent to Paystack to pay securely.';
    }));

    $('#checkout-form').addEventListener('submit', placeOrder);
  }
}

async function verifyReturn(reference) {
  $('#checkout-layout').hidden = true;
  $('#checkout-return').innerHTML = `<div class="card center" style="margin-block:24px"><span class="spinner"></span><p>Confirming your payment…</p></div>`;
  try {
    const result = await api(`/api/payments?action=verify&reference=${encodeURIComponent(reference)}`);
    if (result.status === 'success') {
      clearCart();
      location.replace(`order.html?id=${encodeURIComponent(result.order_id)}&paid=1`);
    } else {
      $('#checkout-return').innerHTML = `<div class="alert alert-warn">Payment status: ${escapeHtml(result.status)}. If you were charged, it will be confirmed automatically - check your order in your account.</div>
        <p><a class="btn btn-secondary" href="account.html">Go to my orders</a></p>`;
    }
  } catch (err) {
    $('#checkout-return').innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>
      <p><a class="btn btn-secondary" href="account.html">Check my orders</a></p>`;
  }
}

async function placeOrder(e) {
  e.preventDefault();
  const btn = $('#place-order');
  const alertBox = $('#checkout-alert');
  alertBox.hidden = true;

  const state = $('#co-state').value;
  if (!state) { alertBox.hidden = false; alertBox.textContent = 'Choose your delivery state.'; return; }

  const items = getCart().map((i) => ({ product_id: i.productId, quantity: i.qty }));
  const method = document.querySelector('input[name="pay-method"]:checked')?.value || 'manual_transfer';
  setBusy(btn, true, method === 'paystack' ? 'Starting payment…' : 'Placing order…');
  try {
    const payload = {
      items,
      name: $('#co-name').value.trim(),
      phone: $('#co-phone').value.trim(),
      address: {
        street: $('#co-street').value.trim(),
        city: $('#co-city').value.trim(),
        state,
        landmark: $('#co-landmark').value.trim()
      },
      notes: $('#co-notes').value.trim(),
      discount_code: $('#co-discount').value.trim() || null
    };
    const result = await api(`/api/payments?action=${method === 'paystack' ? 'initiate' : 'initiate-manual'}`, {
      method: 'POST', body: payload
    });
    clearCart();
    if (method === 'paystack') location.href = result.authorization_url;
    else location.href = `order.html?id=${encodeURIComponent(result.order_id)}&pay=1`;
  } catch (err) {
    alertBox.hidden = false;
    alertBox.textContent = err.message;
    toast(err.message, 'error');
    setBusy(btn, false);
    btn.textContent = method === 'paystack' ? 'Place order and pay' : 'Place order';
  }
}
