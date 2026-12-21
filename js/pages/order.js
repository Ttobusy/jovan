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

  let reviewed = new Set();
  if (order.payment_status === 'success' && order.order_items.length) {
    const { data: revs } = await supabase.from('reviews').select('order_item_id')
      .eq('customer_id', me.user.id).in('order_item_id', order.order_items.map((i) => i.id));
    reviewed = new Set((revs || []).map((r) => r.order_item_id));
  }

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
              <div class="small muted">${statusLabel(i.fulfillment_status)}</div>
              ${order.payment_status === 'success' && i.product_id && i.vendor_id
                ? (reviewed.has(i.id)
                    ? '<span class="tiny muted">Reviewed</span>'
                    : `<button class="btn btn-sm btn-ghost" type="button" data-review="${i.id}" data-product="${i.product_id}" data-vendor="${i.vendor_id}">Review</button>`)
                : ''}</span>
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

  const dialog = $('#review-dialog');
  document.querySelectorAll('[data-review]').forEach((b) => b.addEventListener('click', () => {
    $('#rv-item').value = b.dataset.review;
    $('#rv-product').value = b.dataset.product;
    $('#rv-vendor').value = b.dataset.vendor;
    dialog.showModal();
  }));
  $('#rv-cancel').addEventListener('click', () => dialog.close());
  $('#review-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#rv-submit');
    setBusy(btn, true, 'Sending…');
    const { error: rvErr } = await supabase.from('reviews').insert({
      order_item_id: $('#rv-item').value,
      product_id: $('#rv-product').value,
      vendor_id: $('#rv-vendor').value,
      customer_id: me.user.id,
      rating: Number($('#rv-rating').value),
      title: $('#rv-title').value.trim() || null,
      body: $('#rv-body').value.trim()
    });
    setBusy(btn, false);
    btn.textContent = 'Submit review';
    if (rvErr) return toast(rvErr.message, 'error');
    dialog.close();
    toast('Thank you - your review was sent for moderation.', 'success');
    setTimeout(() => location.reload(), 800);
  });
}

async function renderPaymentPanel(order) {
  const panel = $('#payment-panel');
  if (!panel) return;
  const details = await fetchPaymentDetails();

  if (order.payment_method === 'vendor_direct') return renderVendorDirect(order, panel);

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
               <div class="field"><label for="tr-ref">Transfer reference / session ID</label><input id="tr-ref" required maxlength="80"><span class="hint">Use <strong>${escapeHtml(order.order_number)}</strong> in your narration so the payment can be matched to this order.</span></div>
               <div class="field"><label for="tr-note">Note <span class="muted">optional</span></label><textarea id="tr-note" maxlength="500" style="min-height:70px"></textarea></div>
               <button class="btn btn-block" type="submit" id="tr-submit">I have paid - submit details</button>
             </form>`}
      </div>
    </div>`;

  bindManualForm(order);
}

async function renderVendorDirect(order, panel) {
  const snap = order.vendor_payment_snapshot || {};
  const deadline = order.payment_due_at ? new Date(order.payment_due_at) : null;
  const submitted = Boolean(order.manual_payment_submitted_at);
  let proofUrl = '';
  if (order.payment_proof_path) {
    const { data } = await supabase.storage.from('payment-proofs').createSignedUrl(order.payment_proof_path, 3600);
    proofUrl = data?.signedUrl || '';
  }

  panel.innerHTML = `
    <div class="grid grid-2" style="margin-top:16px">
      <div>${paymentDetailsHtml({
        bank_name: snap.bank_name || '',
        account_number: snap.account_number || '',
        account_name: snap.account_name || '',
        instructions: snap.instructions || 'Use your order number as the transfer description, then upload your proof here.'
      }, { heading: 'Pay the store directly', amountKobo: order.total_kobo, money: formatNaira })}
      ${snap.payment_link ? `<p style="margin-top:8px"><a class="btn btn-secondary btn-sm" href="${escapeHtml(snap.payment_link)}" target="_blank" rel="noopener">Pay on the store's payment page ↗</a></p>` : ''}</div>
      <div class="card">
        ${deadline ? `<div class="alert" id="pay-deadline" role="status">Time left to pay: <strong id="pay-countdown">…</strong></div>` : ''}
        ${submitted ? `
          <h2 style="font-size:1.2rem" class="mt-0">Proof submitted</h2>
          <p class="small">Sender: <strong>${escapeHtml(order.manual_payment_sender || '')}</strong><br>
            Reference: <strong>${escapeHtml(order.manual_payment_ref || '')}</strong><br>
            Submitted ${formatDate(order.manual_payment_submitted_at, true)}</p>
          ${proofUrl ? `<a class="btn btn-sm btn-secondary" href="${escapeHtml(proofUrl)}" target="_blank" rel="noopener">View your proof</a>` : ''}
          <div class="alert" style="margin-top:10px">Waiting for the store to confirm. Your order is marked paid once they do.</div>`
        : `<h2 style="font-size:1.2rem" class="mt-0">Already paid?</h2>
           <form id="vendor-transfer-form">
             <div class="field"><label for="vt-file">Payment screenshot</label>
               <input id="vt-file" type="file" accept="image/jpeg,image/png,image/webp" required>
               <span class="hint">JPEG, PNG or WebP, max 5MB.</span></div>
             <div class="field"><label for="vt-sender">Name on the transfer</label><input id="vt-sender" required maxlength="100"></div>
             <div class="field"><label for="vt-ref">Transfer reference / session ID</label><input id="vt-ref" required maxlength="80"><span class="hint">Use <strong>${escapeHtml(order.order_number)}</strong> in your narration so the payment can be matched to this order.</span></div>
             <div class="field"><label for="vt-note">Note <span class="muted">optional</span></label><textarea id="vt-note" maxlength="500" style="min-height:60px"></textarea></div>
             <button class="btn btn-block" type="submit" id="vt-submit">I have paid - submit proof</button>
           </form>`}
      </div>
    </div>`;

  if ($('#vt-ref') && !$('#vt-ref').value) $('#vt-ref').value = order.order_number;

  if (deadline) {
    const el = $('#pay-countdown');
    const tick = () => {
      const ms = deadline.getTime() - Date.now();
      if (!el) return;
      if (ms <= 0) {
        el.textContent = 'closed';
        $('#pay-deadline')?.classList.add('alert-danger');
        $('#vt-submit')?.setAttribute('disabled', '');
        return;
      }
      const m = Math.floor(ms / 60000);
      const sec = Math.floor((ms % 60000) / 1000);
      el.textContent = `${m}m ${String(sec).padStart(2, '0')}s`;
    };
    tick();
    setInterval(tick, 1000);
  }

  $('#vendor-transfer-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = $('#vt-file').files[0];
    if (!file) return toast('Choose your payment screenshot.', 'error');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return toast('Use a JPEG, PNG or WebP image.', 'error');
    if (file.size > 5 * 1024 * 1024) return toast('The screenshot must be under 5MB.', 'error');

    const btn = $('#vt-submit');
    setBusy(btn, true, 'Submitting…');
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-50);
    const proofPath = `${me.user.id}/${order.id}/${crypto.randomUUID()}-${safe}`;
    const { error: upErr } = await supabase.storage.from('payment-proofs').upload(proofPath, file, { upsert: false });
    if (upErr) {
      toast(upErr.message, 'error');
      setBusy(btn, false);
      btn.textContent = 'I have paid - submit proof';
      return;
    }
    try {
      await api('/api/payments?action=submit-vendor-transfer', {
        method: 'POST',
        body: {
          order_id: order.id,
          sender_name: $('#vt-sender').value.trim(),
          reference: $('#vt-ref').value.trim(),
          proof_path: proofPath,
          note: $('#vt-note').value.trim()
        }
      });
      toast('Proof submitted. The store will confirm it.', 'success');
      setTimeout(() => location.reload(), 800);
    } catch (err) {
      toast(err.message, 'error');
      setBusy(btn, false);
      btn.textContent = 'I have paid - submit proof';
    }
  });
}

async function bindManualForm(order) {
  if ($('#tr-ref') && !$('#tr-ref').value) $('#tr-ref').value = order.order_number;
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
