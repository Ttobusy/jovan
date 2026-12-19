import { supabase } from '../supabase.js';
import { requireUser } from '../auth.js';
import { api } from '../api.js';
import { $, escapeHtml, formatDate, statusClass, statusLabel, emptyState, setBusy, toast } from '../ui.js';
import { formatNaira } from '../money.js';
import { fetchPaymentDetails, paymentDetailsHtml } from '../payment-details.js';

const me = await requireUser();
const id = new URLSearchParams(location.search).get('id');
const justPaid = new URLSearchParams(location.search).get('paid') === '1';

if (me && id) load();

async function load() {
  const { data: order, error } = await supabase.from('orders')
    .select('*, order_items(*)').eq('id', id).maybeSingle();
  if (error || !order) {
    $('#order-root').innerHTML = emptyState('Order not found.', 'Check that you are signed in to the account that placed it.', '<a class="btn btn-sm" href="account.html">My account</a>');
    return;
  }

  const flow = ['pending_payment', 'paid', 'processing', 'shipped', 'delivered', 'completed'];
  const idx = flow.indexOf(order.status);
  const address = order.delivery_address || {};

  $('#order-root').innerHTML = `
    ${justPaid || order.payment_status === 'success' ? '<div class="alert alert-success">Payment confirmed. Thank you!</div>' : ''}
    <div class="between">
      <div>
        <span class="eyebrow">Order ${escapeHtml(order.order_number)}</span>
        <h1 style="margin:4px 0">${order.payment_status === 'success' ? 'Thank you for your order.' : 'Waiting for payment.'}</h1>
        <p class="muted small">Placed ${formatDate(order.created_at, true)}</p>
      </div>
      <div class="cluster">
        <span class="badge ${statusClass(order.status)}">${statusLabel(order.status)}</span>
        <span class="badge ${statusClass(order.payment_status)}">Payment: ${statusLabel(order.payment_status)}</span>
      </div>
    </div>

    ${order.status !== 'cancelled' && order.status !== 'refunded' ? `
      <ol class="steps" style="margin-top:24px;list-style:none;padding:0">
        ${flow.map((s, i) => `<li class="step ${i <= idx ? 'active' : ''}"><b>${i + 1}</b> ${statusLabel(s)}</li>`).join('')}
      </ol>` : ''}

    <div class="grid grid-2" style="margin-top:16px;align-items:start">
      <div class="card">
        <h2 style="font-size:1.2rem">Items</h2>
        ${order.order_items.map((i) => `
          <div class="order-line">
            <span>${escapeHtml(i.title_snapshot)} <span class="muted">× ${i.quantity}</span>
              <div class="small muted">${statusLabel(i.fulfillment_status)}</div></span>
            <strong class="money">${formatNaira(i.line_total_kobo)}</strong>
          </div>`).join('')}
        <div class="summary-line"><span>Subtotal</span><span class="money">${formatNaira(order.subtotal_kobo)}</span></div>
        <div class="summary-line"><span>Delivery</span><span class="money">${formatNaira(order.delivery_kobo)}</span></div>
        ${order.discount_kobo ? `<div class="summary-line"><span>Discount</span><span class="money">−${formatNaira(order.discount_kobo)}</span></div>` : ''}
        <div class="summary-line summary-total"><span>Total</span><span class="money">${formatNaira(order.total_kobo)}</span></div>
      </div>
      <div id="payment-panel" style="grid-column:1/-1"></div>
      <div class="card">
        <h2 style="font-size:1.2rem">Delivery</h2>
        <p class="small">${escapeHtml(order.customer_name || '')}<br>
          ${escapeHtml(order.customer_phone || '')}<br>
          ${escapeHtml([address.street, address.city, address.state, address.landmark].filter(Boolean).join(', ') || 'No address on file')}</p>
        <hr class="hr">
        <p class="small muted">Keep your order number. Contact the store for delivery updates, or <a href="support.html">JOVAN support</a> for a problem with payment.</p>
      </div>
    </div>`;

  if (order.payment_status !== 'success') await renderPaymentPanel(order);
}

async function renderPaymentPanel(order) {
  const panel = $('#payment-panel');
  if (!panel) return;
  const details = await fetchPaymentDetails();

  if (order.payment_method !== 'manual_transfer') {
    panel.innerHTML = '<div class="alert alert-warn">Payment is still pending for this order. If you were charged, wait a minute and refresh - Paystack confirms automatically.</div>';
    return;
  }

  panel.innerHTML = `
    <div class="grid grid-2" style="margin-top:16px">
      <div>${paymentDetailsHtml(details, { heading: 'Transfer to JOVAN', amountKobo: order.total_kobo, money: formatNaira })}</div>
      <div class="card">
        ${order.manual_payment_submitted_at
          ? `<h2 style="font-size:1.2rem" class="mt-0">Transfer submitted</h2>
             <p class="small">Sender: <strong>${escapeHtml(order.manual_payment_sender || '')}</strong><br>
               Reference: <strong>${escapeHtml(order.manual_payment_ref || '')}</strong><br>
               Submitted ${formatDate(order.manual_payment_submitted_at, true)}</p>
             <div class="alert">We are checking the account. Your order is marked paid once JOVAN confirms it.</div>`
          : `<h2 style="font-size:1.2rem" class="mt-0">Already sent the transfer?</h2>
             <form id="transfer-form">
               <div class="field"><label for="tr-sender">Name on the transfer</label><input id="tr-sender" required maxlength="100" autocomplete="name"></div>
               <div class="field"><label for="tr-ref">Transfer reference / session ID</label><input id="tr-ref" required maxlength="80"></div>
               <div class="field"><label for="tr-note">Note <span class="muted">optional</span></label><textarea id="tr-note" maxlength="500" style="min-height:70px"></textarea></div>
               <button class="btn btn-block" type="submit" id="tr-submit">I have paid - submit details</button>
             </form>`}
      </div>
    </div>`;

  $('#transfer-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#tr-submit');
    setBusy(btn, true, 'Submitting…');
    try {
      await api('/api/payments?action=submit-transfer', {
        method: 'POST',
        body: {
          order_id: order.id,
          sender_name: $('#tr-sender').value.trim(),
          transfer_reference: $('#tr-ref').value.trim(),
          note: $('#tr-note').value.trim()
        }
      });
      toast('Transfer details submitted. We will confirm it.', 'success');
      setTimeout(() => location.reload(), 800);
    } catch (err) {
      toast(err.message, 'error');
      setBusy(btn, false);
      btn.textContent = 'I have paid - submit details';
    }
  });
}
