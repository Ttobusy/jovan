import { supabase } from '../supabase.js';
import { requireUser } from '../auth.js';
import { api } from '../api.js';
import { $, escapeHtml, formatDate, statusClass, statusLabel, emptyState, setBusy, toast } from '../ui.js';
import { formatNaira } from '../money.js';
import { fetchPaymentDetails } from '../payment-details.js';
import { paySlip, proofField, bindProofField, uploadProof, runCountdown } from '../pay-ui.js';
import { proofCode } from '../proof-code.js';
import { addToCart } from '../cart.js';

const me = await requireUser();
const id = new URLSearchParams(location.search).get('id');
const root = $('#order-root');
let shown = '';
let timer = 0;

if (me && id) { bindReview(); load(); }
else if (me) location.replace('account.html');

const stamp = (o) => [o.status, o.payment_status, o.manual_payment_submitted_at, o.payment_due_at, ...o.order_items.map((i) => i.fulfillment_status)].join('|');

async function fetchOrder() {
  return supabase.from('orders').select('*, order_items(*)').eq('id', id).maybeSingle();
}

async function load() {
  const { data: order, error } = await fetchOrder();
  if (error) {
    root.innerHTML = emptyState('This order did not load.', 'Check your connection and try again.', '<button class="btn btn-sm" type="button" id="order-retry">Try again</button>');
    $('#order-retry').addEventListener('click', load);
    return;
  }
  if (!order) {
    root.innerHTML = emptyState('Order not found.', 'Check that you are signed in to the account that placed it.', '<a class="btn btn-sm" href="account.html">My account</a>');
    return;
  }
  shown = stamp(order);
  await render(order);
  watch(order);
}

/** While something can still change, look for it every 12 seconds. */
function watch(order) {
  clearInterval(timer);
  if (['cancelled', 'refunded', 'completed', 'delivered'].includes(order.status)) return;
  timer = setInterval(async () => {
    if (document.hidden) return;
    const { data } = await fetchOrder();
    if (!data || stamp(data) === shown) return;
    const paidNow = data.payment_status === 'success' && !shown.includes('success');
    // Never redraw over a half-filled form.
    if (!paidNow && $('#proof-form') && [...document.querySelectorAll('#proof-form input')].some((i) => i.value)) return;
    if (paidNow) toast('Payment confirmed.', 'success');
    load();
  }, 12000);
}

const FLOW = [['pending_payment', 'Payment'], ['paid', 'Confirmed'], ['processing', 'Being prepared'], ['shipped', 'On the way'], ['delivered', 'Delivered']];

function heading(o) {
  if (o.status === 'refunded' || o.payment_status === 'refunded') return 'This order was refunded.';
  if (o.status === 'cancelled') return 'This order was cancelled.';
  if (o.payment_status === 'success') return 'Thank you for your order.';
  return o.manual_payment_submitted_at ? 'Your proof is being checked.' : 'Waiting for payment.';
}

function supportLink(o, about) {
  const q = new URLSearchParams({ subject: `${about} - order ${o.order_number}`, message: `Order ${o.order_number}\nProof code ${proofCode('order', o.id)}\n\n` });
  return `support.html?${q}`;
}

async function render(o) {
  const at = o.status === 'completed' ? FLOW.length - 1 : FLOW.findIndex(([s]) => s === o.status);
  const address = o.delivery_address || {};
  const paid = o.payment_status === 'success';
  const over = ['cancelled', 'refunded'].includes(o.status);
  const code = proofCode('order', o.id);
  let reviewed = new Set();
  if (paid && o.order_items.length) {
    const { data } = await supabase.from('reviews').select('order_item_id').eq('customer_id', me.user.id).in('order_item_id', o.order_items.map((i) => i.id));
    reviewed = new Set((data || []).map((r) => r.order_item_id));
  }

  root.innerHTML = `
    <header class="order-head">
      <div><span class="eyebrow">Order ${escapeHtml(o.order_number)}</span>
        <h1>${heading(o)}</h1>
        <p class="muted small">Placed ${formatDate(o.created_at, true)}</p></div>
      ${paid ? '<span class="paid-stamp" role="img" aria-label="Paid">PAID</span>' : ''}
    </header>
    ${over ? '' : `<ol class="track" aria-label="Order progress">${FLOW.map(([, label], i) => `<li class="${i < at ? 'is-done' : i === at ? 'is-now' : ''}"${i === at ? ' aria-current="step"' : ''}>${label}</li>`).join('')}</ol>`}
    <div id="payment-panel"></div>
    <div class="grid grid-2 order-grid">
      <section class="card">
        <h2>Items</h2>
        ${o.order_items.map((i) => `
          <div class="order-line">
            <span>${escapeHtml(i.title_snapshot)} <span class="muted">× ${i.quantity}</span>
              ${paid ? `<span class="small muted" style="display:block">${statusLabel(i.fulfillment_status)}</span>` : ''}
              ${paid && i.product_id && i.vendor_id ? (reviewed.has(i.id) ? '<span class="tiny muted">Reviewed</span>'
                : `<button class="btn btn-sm btn-ghost no-print" type="button" data-review="${i.id}" data-product="${i.product_id}" data-vendor="${i.vendor_id}">Review</button>`) : ''}</span>
            <strong class="money">${formatNaira(i.line_total_kobo)}</strong>
          </div>`).join('')}
        <div class="summary-line"><span>Subtotal</span><span class="money">${formatNaira(o.subtotal_kobo)}</span></div>
        <div class="summary-line"><span>Delivery</span><span class="money">${formatNaira(o.delivery_kobo)}</span></div>
        ${o.discount_kobo ? `<div class="summary-line"><span>Discount</span><span class="money">−${formatNaira(o.discount_kobo)}</span></div>` : ''}
        <div class="summary-line summary-total"><span>Total</span><span class="money">${formatNaira(o.total_kobo)}</span></div>
        <div class="cluster no-print" style="margin-top:14px">
          <button class="btn btn-sm btn-secondary" type="button" id="buy-again">Buy again</button>
          ${paid ? '<button class="btn btn-sm btn-ghost" type="button" id="print-receipt">Print or save receipt</button>' : ''}
        </div>
      </section>
      <section class="card">
        <h2>Delivery</h2>
        <p class="small">${escapeHtml(o.customer_name || '')}<br>${escapeHtml(o.customer_phone || '')}<br>
          ${escapeHtml([address.street, address.city, address.state, address.landmark].filter(Boolean).join(', ') || 'No address on file')}</p>
        ${o.notes && !over ? `<p class="small muted">Your note: ${escapeHtml(o.notes)}</p>` : ''}
        <hr class="hr">
        <dl class="facts">
          <div><dt>Order number</dt><dd>${escapeHtml(o.order_number)} <button class="slip-copy no-print" type="button" data-copy="${escapeHtml(o.order_number)}" aria-label="Copy order number">Copy</button></dd></div>
          <div><dt>Proof code</dt><dd>${code} <button class="slip-copy no-print" type="button" data-copy="${code}" aria-label="Copy proof code">Copy</button></dd></div>
          ${paid && o.manual_payment_ref ? `<div><dt>Bank reference</dt><dd>${escapeHtml(o.manual_payment_ref)}</dd></div>` : ''}
          ${paid && o.payment_confirmed_at ? `<div><dt>Payment confirmed</dt><dd>${formatDate(o.payment_confirmed_at, true)}</dd></div>` : ''}
        </dl>
        <a class="btn btn-sm btn-secondary no-print" href="${escapeHtml(supportLink(o, 'Problem'))}">Report a problem</a>
      </section>
    </div>`;

  document.querySelectorAll('[data-review]').forEach((b) => b.addEventListener('click', () => {
    $('#rv-item').value = b.dataset.review; $('#rv-product').value = b.dataset.product; $('#rv-vendor').value = b.dataset.vendor;
    $('#review-dialog').showModal();
  }));
  $('#print-receipt')?.addEventListener('click', () => window.print());
  $('#buy-again').addEventListener('click', (e) => buyAgain(o, e.currentTarget));
  await panel(o, code);
}

/** Uses today's price and stock, not the ones on the old order. */
async function buyAgain(o, btn) {
  setBusy(btn, true, 'Adding…');
  const ids = o.order_items.map((i) => i.product_id).filter(Boolean);
  const { data } = ids.length ? await supabase.from('public_products').select('*').in('id', ids) : { data: [] };
  const live = (data || []).filter((p) => p.stock > 0);
  live.forEach((p) => addToCart({ productId: p.id, title: p.title, priceKobo: Number(p.price_kobo), image: p.images?.[0] || '', vendorId: p.vendor_id, vendorName: p.vendor_name, vendorSlug: p.vendor_slug },
    Math.min(p.stock, o.order_items.find((i) => i.product_id === p.id).quantity)));
  setBusy(btn, false);
  if (!live.length) return toast('These items are no longer on sale.', 'error');
  const missed = o.order_items.length - live.length;
  toast(missed ? `Added ${live.length}. ${missed} no longer on sale.` : 'Added to your cart.', 'success');
  setTimeout(() => { location.href = 'cart.html'; }, 700);
}

async function panel(o, code) {
  const el = $('#payment-panel');
  if (o.status === 'cancelled') {
    el.innerHTML = o.payment_method === 'vendor_direct' ? `<div class="alert alert-warn">No proof of payment arrived in time, so the items went back on sale. If you did pay, tell us and quote <strong>${code}</strong>. <a href="${escapeHtml(supportLink(o, 'I paid for a cancelled order'))}">I paid for this order</a></div>` : '';
    return;
  }
  if (o.payment_status !== 'pending') return;
  const direct = o.payment_method === 'vendor_direct';
  if (!direct && o.payment_method !== 'manual_transfer') {
    el.innerHTML = '<div class="alert alert-warn">Payment is still pending for this order. If you were charged, wait a minute and refresh this page.</div>';
    return;
  }

  const snap = direct ? o.vendor_payment_snapshot || {} : await fetchPaymentDetails();
  if (o.manual_payment_submitted_at) {
    let url = '';
    if (o.payment_proof_path) url = (await supabase.storage.from('payment-proofs').createSignedUrl(o.payment_proof_path, 3600)).data?.signedUrl || '';
    const waited = Date.now() - new Date(o.manual_payment_submitted_at).getTime();
    el.innerHTML = `
      <section class="card proof-sent">
        ${url ? `<a class="proof-thumb" href="${escapeHtml(url)}" target="_blank" rel="noopener"><img src="${escapeHtml(url)}" alt="Your payment screenshot"></a>` : ''}
        <div>
          <h2>Proof sent ${formatDate(o.manual_payment_submitted_at, true)}</h2>
          <p>${direct ? 'The store is checking its account.' : 'JOVAN is checking its account.'} This page updates by itself when the money is confirmed.</p>
          <dl class="facts">
            <div><dt>Amount</dt><dd>${formatNaira(o.total_kobo)}</dd></div>
            <div><dt>Sender</dt><dd>${escapeHtml(o.manual_payment_sender || '')}</dd></div>
            <div><dt>Bank reference</dt><dd>${escapeHtml(o.manual_payment_ref || '')}</dd></div>
            <div><dt>Proof code</dt><dd>${code}</dd></div>
          </dl>
          ${waited > 864e5 ? `<p><a class="btn btn-sm btn-secondary" href="${escapeHtml(supportLink(o, 'Payment not confirmed'))}">Ask JOVAN to look into it</a></p>` : ''}
        </div>
      </section>`;
    return;
  }

  el.innerHTML = `
    <div class="pay-now">
      ${paySlip({
        title: direct ? 'Pay the store' : 'Transfer to JOVAN', amountKobo: o.total_kobo, bank: snap.bank_name, number: snap.account_number, name: snap.account_name, code,
        note: direct ? snap.instructions || '' : '', link: direct ? snap.payment_link : '', linkLabel: "Pay on the store's payment page"
      })}
      <section class="card">
        ${direct && o.payment_due_at ? '<div class="pay-clock" id="pay-clock" role="timer"><span>Time left to pay</span><strong data-left></strong><i aria-hidden="true"></i></div>' : ''}
        <h2>Sent it? Show the store</h2>
        <form id="proof-form" novalidate>
          ${direct ? proofField('pf-file') : ''}
          <div class="field"><label for="pf-sender">Name on the sending account</label><input id="pf-sender" required minlength="2" maxlength="100" autocomplete="name"></div>
          <div class="field"><label for="pf-ref">Bank reference or session ID</label><input id="pf-ref" required minlength="3" maxlength="80" autocomplete="off" aria-describedby="pf-ref-hint">
            <span class="hint" id="pf-ref-hint">It is on the receipt in your bank app. This is the bank's number, not your proof code.</span></div>
          <div class="field"><label for="pf-note">Note <span class="muted">optional</span></label><input id="pf-note" maxlength="500"></div>
          <div class="alert alert-danger" id="pf-alert" role="alert" hidden></div>
          <button class="btn btn-block" type="submit" id="pf-submit">Send proof of payment</button>
        </form>
      </section>
    </div>`;

  const clock = $('#pay-clock');
  if (clock) runCountdown(clock, new Date(o.created_at).getTime(), new Date(o.payment_due_at).getTime(), () => {
    clock.outerHTML = `<div class="alert alert-warn">The time to pay has passed. <strong>Do not send money now.</strong> If you already paid, send your proof below.</div>`;
  });

  const proof = direct ? bindProofField('pf-file') : null;
  $('#proof-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertBox = $('#pf-alert');
    alertBox.hidden = true;
    const file = proof?.get();
    if (proof && !file) return;
    if (!e.target.reportValidity()) return;
    const btn = $('#pf-submit');
    try {
      const body = { order_id: o.id, sender_name: $('#pf-sender').value.trim(), note: $('#pf-note').value.trim() };
      if (direct) {
        setBusy(btn, true, 'Uploading…');
        body.proof_path = await uploadProof(`${me.user.id}/${o.id}`, file);
        body.reference = $('#pf-ref').value.trim();
      } else body.transfer_reference = $('#pf-ref').value.trim();
      setBusy(btn, true, 'Sending…');
      await api(`/api/payments?action=${direct ? 'submit-vendor-transfer' : 'submit-transfer'}`, { method: 'POST', body });
      toast('Proof sent.', 'success');
      await load();
    } catch (err) {
      alertBox.textContent = err.message;
      alertBox.hidden = false;
      setBusy(btn, false);
    }
  });
}

function bindReview() {
  const dialog = $('#review-dialog');
  $('#rv-cancel').addEventListener('click', () => dialog.close());
  $('#review-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#rv-submit');
    setBusy(btn, true, 'Sending…');
    const { error } = await supabase.from('reviews').insert({
      order_item_id: $('#rv-item').value, product_id: $('#rv-product').value, vendor_id: $('#rv-vendor').value, customer_id: me.user.id,
      rating: Number($('#rv-rating').value), title: $('#rv-title').value.trim() || null, body: $('#rv-body').value.trim()
    });
    setBusy(btn, false);
    if (error) return toast(error.message, 'error');
    dialog.close();
    e.target.reset();
    toast('Thank you - your review was sent for moderation.', 'success');
    load();
  });
}
