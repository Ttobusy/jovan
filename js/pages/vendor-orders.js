import { supabase } from '../supabase.js';
import { api } from '../api.js';
import { $, escapeHtml, formatDate, statusClass, statusLabel, toast, emptyState } from '../ui.js';
import { formatNaira } from '../money.js';
import { vendorContext } from './vendor-common.js';
import { DEMO_ORDERS } from '../demo-data.js';

const ctx = await vendorContext();
if (ctx?.vendor) init(); else if (ctx) location.replace('vendor-dashboard.html');

const demo = Boolean(ctx?.demo);
let items = [];
let filter = 'all';

const NEXT = {
  paid: ['processing', 'shipped', 'delivered'],
  processing: ['shipped', 'delivered'],
  shipped: ['delivered']
};

async function init() {
  document.querySelectorAll('#order-tabs button').forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.filter;
    document.querySelectorAll('#order-tabs button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    render();
  }));
  $('#close-order').addEventListener('click', () => $('#order-dialog').close());

  if (demo) {
    items = DEMO_ORDERS;
    render();
    return;
  }

  const { data, error } = await supabase.from('order_items')
    .select('id, title_snapshot, quantity, line_total_kobo, vendor_net_kobo, fulfillment_status, created_at, orders(id, order_number, customer_name, customer_email, customer_phone, delivery_address, payment_status, status, payment_method, manual_payment_submitted_at, manual_payment_sender, manual_payment_ref, payment_proof_path)')
    .eq('vendor_id', ctx.vendor.id).order('created_at', { ascending: false });
  if (error) return toast(error.message, 'error');
  items = data || [];
  render();
}

function render() {
  const list = filter === 'all' ? items : items.filter((i) => i.fulfillment_status === filter);
  $('#orders-list').innerHTML = !list.length
    ? emptyState('Nothing here yet.', 'Orders appear as soon as a customer pays.')
    : `<div class="table-wrap"><table class="data">
        <thead><tr><th>Order</th><th>Item</th><th>Customer</th><th>Payment</th><th>Fulfilment</th><th class="num">Your share</th><th>Actions</th></tr></thead>
        <tbody>${list.map((i) => `
          <tr>
            <td>${escapeHtml(i.orders?.order_number || '—')}<div class="small muted">${formatDate(i.created_at)}</div></td>
            <td>${escapeHtml(i.title_snapshot)} × ${i.quantity}</td>
            <td>${escapeHtml(i.orders?.customer_name || 'Customer')}</td>
            <td><span class="badge ${statusClass(i.orders?.payment_status)}">${statusLabel(i.orders?.payment_status)}</span>
              ${['manual_transfer', 'vendor_direct'].includes(i.orders?.payment_method) && i.orders?.payment_status !== 'success'
                ? `<div class="small muted">${i.orders?.manual_payment_submitted_at ? 'Transfer submitted' : 'Awaiting transfer'}${i.orders?.payment_proof_path ? ' · proof' : ''}</div>` : ''}</td>
            <td><span class="badge ${statusClass(i.fulfillment_status)}">${statusLabel(i.fulfillment_status)}</span></td>
            <td class="num">${formatNaira(i.vendor_net_kobo)}</td>
            <td class="table-actions">
              <button class="btn btn-sm btn-secondary" data-view="${i.id}">Details</button>
              ${!demo && (NEXT[i.fulfillment_status] || []).length ? `<select data-next="${i.id}" aria-label="Update fulfilment status" style="min-height:34px;width:auto;padding:4px 8px;font-size:.8rem">
                <option value="">Update…</option>
                ${NEXT[i.fulfillment_status].map((s) => `<option value="${s}">${statusLabel(s)}</option>`).join('')}
              </select>` : ''}
            </td>
          </tr>`).join('')}</tbody>
      </table></div>`;

  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => detail(b.dataset.view)));
  document.querySelectorAll('[data-next]').forEach((sel) => sel.addEventListener('change', async () => {
    if (!sel.value) return;
    sel.disabled = true;
    const { error } = await supabase.from('order_items').update({ fulfillment_status: sel.value }).eq('id', sel.dataset.next);
    if (error) { toast(error.message, 'error'); sel.disabled = false; sel.value = ''; return; }
    toast('Fulfilment updated.', 'success');
    const item = items.find((i) => i.id === sel.dataset.next);
    if (item) item.fulfillment_status = sel.value;
    render();
  }));
}

async function detail(id) {
  const i = items.find((x) => x.id === id);
  const o = i?.orders || {};
  const address = o.delivery_address || {};
  $('#order-detail').innerHTML = `
    <h2 id="order-dialog-title">${escapeHtml(o.order_number || 'Order')}</h2>
    <p class="muted small">Placed ${formatDate(o.created_at, true)} · Payment <span class="badge ${statusClass(o.payment_status)}">${statusLabel(o.payment_status)}</span></p>
    <div class="hr"></div>
    <h3>Customer</h3>
    <p>${escapeHtml(o.customer_name || 'Customer')}<br>
      <a href="mailto:${encodeURIComponent(o.customer_email || '')}">${escapeHtml(o.customer_email || '')}</a><br>
      ${escapeHtml(o.customer_phone || '')}</p>
    <h3>Delivery address</h3>
    <p>${escapeHtml([address.street, address.city, address.state, address.landmark].filter(Boolean).join(', ') || 'Not provided')}</p>
    ${['manual_transfer', 'vendor_direct'].includes(o.payment_method) && o.payment_status !== 'success' ? `
      <h3>Bank transfer</h3>
      ${o.manual_payment_submitted_at
        ? `<p class="small">Sender: <strong>${escapeHtml(o.manual_payment_sender || '')}</strong><br>
             Reference: <strong>${escapeHtml(o.manual_payment_ref || '')}</strong><br>
             Submitted ${formatDate(o.manual_payment_submitted_at, true)}</p>
           ${o.payment_proof_path ? '<p><a class="btn btn-sm btn-secondary" id="view-proof" href="#" target="_blank" rel="noopener">View payment proof</a></p>' : ''}`
        : '<p class="small muted">The customer has not submitted transfer details yet.</p>'}
      <button class="btn btn-sm" type="button" data-confirm-transfer="${escapeHtml(o.id)}">Confirm transfer received</button>
      <p class="tiny muted">Only confirm after the money is in ${o.payment_method === 'vendor_direct' ? 'your account' : 'the JOVAN account'}. This marks the whole order paid.</p>` : ''}
    <h3>Item</h3>
    <div class="order-line"><span>${escapeHtml(i.title_snapshot)} × ${i.quantity}</span><strong>${formatNaira(i.line_total_kobo)}</strong></div>
    <div class="order-line"><span>Your share after JOVAN commission</span><strong>${formatNaira(i.vendor_net_kobo)}</strong></div>
    <p class="small muted" style="margin-top:12px">Paystack split payments settle your share at checkout. JOVAN records the settlement after delivery.</p>`;
  $('#order-dialog').showModal();

  if (o.payment_proof_path) {
    const { data } = await supabase.storage.from('payment-proofs').createSignedUrl(o.payment_proof_path, 3600);
    if (data?.signedUrl) document.querySelector('#view-proof')?.setAttribute('href', data.signedUrl);
  }

  document.querySelectorAll('[data-confirm-transfer]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Confirm the transfer is in the JOVAN account?')) return;
    b.disabled = true;
    try {
      await api('/api/vendor?action=confirm-transfer', { method: 'POST', body: { order_id: b.dataset.confirmTransfer } });
      toast('Payment confirmed.', 'success');
      $('#order-dialog').close();
      setTimeout(() => location.reload(), 700);
    } catch (err) {
      toast(err.message, 'error');
      b.disabled = false;
    }
  }));
}
