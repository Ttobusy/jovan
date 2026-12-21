import { supabase } from '../supabase.js';
import { api } from '../api.js';
import { $, escapeHtml, formatDate, statusClass, statusLabel, toast, emptyState } from '../ui.js';
import { formatNaira } from '../money.js';
import { vendorContext } from './vendor-common.js';
import { DEMO_ORDERS } from '../demo-data.js';

const ctx = await vendorContext();
const demo = Boolean(ctx?.demo);

const NEXT = {
  paid: ['processing', 'shipped', 'delivered'],
  processing: ['shipped', 'delivered'],
  shipped: ['delivered']
};

const state = { tab: 'all', q: '', sort: 'new', payment: '', fulfilment: '', page: 0, size: 20, selected: new Set(), groups: [] };

async function init() {
  bindControls();
  if (demo) {
    state.groups = groupItems(DEMO_ORDERS.map((i, n) => ({
      ...i,
      orders: { ...i.orders, id: 'demo-order-' + n, created_at: i.created_at, total_kobo: i.line_total_kobo, payment_method: 'vendor_direct', fulfillment_status: i.fulfillment_status }
    })));
    render();
    return;
  }
  await load();
}

async function load() {
  $('#orders-list').innerHTML = '<div style="padding:16px" class="stack"><div class="skeleton" style="height:34px"></div><div class="skeleton" style="height:34px"></div><div class="skeleton" style="height:34px"></div></div>';
  const { data, error } = await supabase.from('order_items')
    .select('id, title_snapshot, quantity, line_total_kobo, vendor_net_kobo, fulfillment_status, created_at, orders(id, order_number, customer_name, customer_email, customer_phone, delivery_address, payment_status, status, payment_method, manual_payment_submitted_at, manual_payment_sender, manual_payment_ref, payment_proof_path, total_kobo, created_at)')
    .eq('vendor_id', ctx.vendor.id).order('created_at', { ascending: false });

  if (error) {
    $('#orders-list').innerHTML = `<div style="padding:16px">${emptyState('Orders could not load.', 'Check your connection and try again.', '<button class="btn btn-sm" type="button" data-retry>Try again</button>')}</div>`;
    $('#orders-count').textContent = '';
    document.querySelector('[data-retry]')?.addEventListener('click', load);
    return;
  }
  state.groups = groupItems(data || []);
  render();
}

// ── Data shaping ─────────────────────────────────────────────────────────
function groupItems(items) {
  const map = new Map();
  for (const item of items) {
    const order = item.orders;
    if (!order) continue;
    const group = map.get(order.id) || { order, items: [] };
    group.items.push(item);
    map.set(order.id, group);
  }
  return [...map.values()];
}

const vendorTotal = (g) => g.items.reduce((n, i) => n + Number(i.line_total_kobo), 0);

function fulfilmentOf(g) {
  const states = g.items.map((i) => i.fulfillment_status);
  if (states.every((s) => s === 'delivered' || s === 'completed')) return 'delivered';
  if (states.some((s) => s === 'shipped')) return 'shipped';
  if (states.some((s) => s === 'processing')) return 'processing';
  if (states.every((s) => s === 'pending_payment')) return 'pending_payment';
  return 'paid';
}

function paymentOf(g) {
  if (g.order.payment_status === 'refunded') return { label: 'Refunded', cls: 'badge-cancelled' };
  if (g.order.payment_status === 'success') return { label: 'Paid', cls: 'badge-paid' };
  if (g.order.manual_payment_submitted_at) return { label: 'Awaiting confirmation', cls: 'badge-pending' };
  return { label: 'Unpaid', cls: 'badge-pending' };
}

function filtered() {
  const q = state.q.toLowerCase();
  let list = state.groups.filter((g) => {
    const pay = paymentOf(g).label;
    const ful = fulfilmentOf(g);
    if (state.tab === 'unpaid' && !(g.order.payment_status === 'pending' && !g.order.manual_payment_submitted_at)) return false;
    if (state.tab === 'awaiting' && !(g.order.payment_status === 'pending' && g.order.manual_payment_submitted_at)) return false;
    if (state.tab === 'unfulfilled' && !(g.order.payment_status === 'success' && ful !== 'delivered')) return false;
    if (state.tab === 'fulfilled' && ful !== 'delivered') return false;
    if (state.payment === 'pending' && pay !== 'Unpaid') return false;
    if (state.payment === 'submitted' && pay !== 'Awaiting confirmation') return false;
    if (state.payment === 'success' && pay !== 'Paid') return false;
    if (state.fulfilment === 'unfulfilled' && ful === 'delivered') return false;
    if (state.fulfilment === 'fulfilled' && ful !== 'delivered') return false;
    if (q) {
      const hay = [g.order.order_number, g.order.customer_name, g.order.customer_email, ...g.items.map((i) => i.title_snapshot)].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  if (state.sort === 'old') list = list.slice().sort((a, b) => new Date(a.order.created_at || 0) - new Date(b.order.created_at || 0));
  else if (state.sort === 'total') list = list.slice().sort((a, b) => vendorTotal(b) - vendorTotal(a));
  else list = list.slice().sort((a, b) => new Date(b.order.created_at || 0) - new Date(a.order.created_at || 0));
  return list;
}

// ── Rendering ───────────────────────────────────────────────────────────
function render() {
  const list = filtered();
  const pages = Math.max(1, Math.ceil(list.length / state.size));
  if (state.page >= pages) state.page = pages - 1;
  const start = state.page * state.size;
  const pageRows = list.slice(start, start + state.size);

  $('#orders-list').innerHTML = !list.length
    ? `<div style="padding:16px">${emptyState(state.groups.length ? 'No orders in this view.' : 'No orders yet.', state.groups.length ? 'Try another tab or clear the filters.' : 'When a customer buys from you, the order appears here.')}</div>`
    : `<div class="table-wrap" style="border:0;border-radius:0">
        <table class="orders-table">
          <thead><tr>
            <th style="width:36px"><input type="checkbox" id="check-all" class="row-check" aria-label="Select all on this page"></th>
            <th>Order</th><th class="hide-sm">Date</th><th>Customer</th><th class="num hide-sm">Total</th>
            <th>Payment</th><th>Fulfilment</th><th class="hide-sm">Items</th>
          </tr></thead>
          <tbody>${pageRows.map((g) => {
            const pay = paymentOf(g);
            const ful = fulfilmentOf(g);
            return `<tr>
              <td><input type="checkbox" class="row-check" data-check="${g.order.id}" aria-label="Select order ${escapeHtml(g.order.order_number)}" ${state.selected.has(g.order.id) ? 'checked' : ''}></td>
              <td><button class="order-link" type="button" data-open="${g.order.id}">${escapeHtml(g.order.order_number)}</button></td>
              <td class="hide-sm">${formatDate(g.order.created_at)}</td>
              <td>${escapeHtml(g.order.customer_name || 'Customer')}</td>
              <td class="num hide-sm">${formatNaira(vendorTotal(g))}</td>
              <td><span class="badge ${pay.cls}">${pay.label}</span></td>
              <td><span class="badge ${statusClass(ful)}">${statusLabel(ful)}</span></td>
              <td class="hide-sm">${g.items.length} item${g.items.length === 1 ? '' : 's'}</td>
            </tr>`;
          }).join('')}</tbody>
        </table>
      </div>`;

  $('#orders-count').textContent = list.length
    ? `Showing ${start + 1}-${Math.min(start + state.size, list.length)} of ${list.length} order${list.length === 1 ? '' : 's'}`
    : 'No orders';
  $('#page-label').textContent = `Page ${state.page + 1} of ${pages}`;
  $('#prev-page').disabled = state.page === 0;
  $('#next-page').disabled = state.page >= pages - 1;
  renderBulk();
}

function renderBulk() {
  const n = state.selected.size;
  $('#bulk-bar').hidden = n === 0;
  $('#bulk-count').textContent = n;
}

// ── Controls ────────────────────────────────────────────────────────────
function bindControls() {
  $('#code-check').addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = $('#code-input').value.trim().replace(/[%_]/g, '');
    if (q.length < 3) return toast('Enter at least 3 characters of the code.', 'error');
    if (demo) return toast('Code checking needs your real store.', 'error');
    const { data, error } = await supabase.from('orders')
      .select('id').or(`order_number.ilike.%${q}%,manual_payment_ref.ilike.%${q}%`).limit(1);
    if (error) return toast(error.message, 'error');
    if (!data?.length) return toast('No order matches that code.', 'error');
    if (!state.groups.find((g) => g.order.id === data[0].id)) return toast('That order is not in your list.', 'error');
    openDetail(data[0].id);
  });

  document.querySelectorAll('#order-tabs [data-tab]').forEach((b) => b.addEventListener('click', () => {
    state.tab = b.dataset.tab; state.page = 0;
    document.querySelectorAll('#order-tabs [data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    render();
  }));
  $('#order-search').addEventListener('input', () => { state.q = $('#order-search').value; state.page = 0; render(); });
  $('#order-sort').addEventListener('change', () => { state.sort = $('#order-sort').value; state.page = 0; render(); });
  $('#order-filter').addEventListener('click', () => {
    const row = $('#order-filter-row');
    const open = row.hidden;
    row.hidden = !open;
    $('#order-filter').setAttribute('aria-expanded', String(open));
  });
  $('#filter-payment').addEventListener('change', () => { state.payment = $('#filter-payment').value; state.page = 0; render(); });
  $('#filter-fulfilment').addEventListener('change', () => { state.fulfilment = $('#filter-fulfilment').value; state.page = 0; render(); });
  $('#prev-page').addEventListener('click', () => { if (state.page > 0) { state.page--; render(); } });
  $('#next-page').addEventListener('click', () => { state.page++; render(); });
  $('#orders-refresh').addEventListener('click', () => (demo ? render() : load()));
  $('#orders-export').addEventListener('click', () => exportCsv(filtered()));
  $('#bulk-export').addEventListener('click', () => exportCsv(filtered().filter((g) => state.selected.has(g.order.id))));
  $('#bulk-clear').addEventListener('click', () => { state.selected.clear(); render(); });
  $('#close-order').addEventListener('click', () => $('#order-dialog').close());

  $('#orders-list').addEventListener('click', (e) => {
    const open = e.target.closest('[data-open]');
    if (open) openDetail(open.dataset.open);
  });
  $('#orders-list').addEventListener('change', (e) => {
    if (e.target.id === 'check-all') {
      document.querySelectorAll('[data-check]').forEach((c) => {
        if (e.target.checked) state.selected.add(c.dataset.check); else state.selected.delete(c.dataset.check);
      });
      renderBulk();
      document.querySelectorAll('[data-check]').forEach((c) => { c.checked = e.target.checked; });
      return;
    }
    const box = e.target.closest('[data-check]');
    if (!box) return;
    if (box.checked) state.selected.add(box.dataset.check); else state.selected.delete(box.dataset.check);
    renderBulk();
  });
}

// ── CSV export ──────────────────────────────────────────────────────────
function exportCsv(groups) {
  if (!groups.length) return toast('Nothing to export in this view.', 'error');
  const rows = [['Order', 'Date', 'Customer', 'Email', 'Items', 'Your total (NGN)', 'Payment', 'Fulfilment']];
  for (const g of groups) {
    rows.push([
      g.order.order_number, g.order.created_at || '', g.order.customer_name || '', g.order.customer_email || '',
      g.items.map((i) => `${i.title_snapshot} x${i.quantity}`).join('; '),
      (vendorTotal(g) / 100).toFixed(2), paymentOf(g).label, fulfilmentOf(g)
    ]);
  }
  const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = `jovan-orders-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast(`${groups.length} order${groups.length === 1 ? '' : 's'} exported.`, 'success');
}

// ── Detail ──────────────────────────────────────────────────────────────
async function openDetail(id) {
  const g = state.groups.find((x) => x.order.id === id);
  if (!g) return;
  const o = g.order;
  const address = o.delivery_address || {};
  const pay = paymentOf(g);
  const ful = fulfilmentOf(g);

  $('#order-detail').innerHTML = `
    <h2 id="order-dialog-title" style="margin-bottom:2px">${escapeHtml(o.order_number)}</h2>
    <p class="small muted" style="margin:0 0 12px">Placed ${formatDate(o.created_at, true)} ·
      <span class="badge ${pay.cls}">${pay.label}</span> <span class="badge ${statusClass(ful)}">${statusLabel(ful)}</span></p>

    <div class="grid grid-2" style="align-items:start">
      <div>
        <h3>Items</h3>
        ${g.items.map((i) => `
          <div style="padding:8px 0;border-bottom:1px solid var(--line)">
            <div class="between"><strong>${escapeHtml(i.title_snapshot)} × ${i.quantity}</strong><span class="money">${formatNaira(i.line_total_kobo)}</span></div>
            <div class="between small muted" style="margin-top:4px">
              <span>Your share ${formatNaira(i.vendor_net_kobo)}</span>
              ${!demo && (NEXT[i.fulfillment_status] || []).length ? `
                <select data-next="${i.id}" aria-label="Update fulfilment for ${escapeHtml(i.title_snapshot)}" style="width:auto;font-size:12px">
                  <option value="">Update…</option>
                  ${NEXT[i.fulfillment_status].map((s) => `<option value="${s}">${statusLabel(s)}</option>`).join('')}
                </select>` : `<span class="badge ${statusClass(i.fulfillment_status)}">${statusLabel(i.fulfillment_status)}</span>`}
            </div>
          </div>`).join('')}
        <div class="between" style="padding-top:8px"><span class="muted small">Your total</span><strong class="money">${formatNaira(vendorTotal(g))}</strong></div>
      </div>
      <div>
        <h3>Customer</h3>
        <p class="small" style="margin:0">${escapeHtml(o.customer_name || 'Customer')}<br>
          <a href="mailto:${encodeURIComponent(o.customer_email || '')}">${escapeHtml(o.customer_email || '')}</a><br>
          ${escapeHtml(o.customer_phone || '')}</p>
        <h3 style="margin-top:12px">Delivery</h3>
        <p class="small" style="margin:0">${escapeHtml([address.street, address.city, address.state, address.landmark].filter(Boolean).join(', ') || 'Not provided')}</p>

        ${['manual_transfer', 'vendor_direct'].includes(o.payment_method) && o.payment_status !== 'success' ? `
          <h3 style="margin-top:12px">Bank transfer</h3>
          ${o.manual_payment_submitted_at
            ? `<p class="small" style="margin:0">Sender: <strong>${escapeHtml(o.manual_payment_sender || '')}</strong><br>
                 Reference: <strong>${escapeHtml(o.manual_payment_ref || '')}</strong><br>
                 Submitted ${formatDate(o.manual_payment_submitted_at, true)}</p>
               ${o.payment_proof_path ? '<p style="margin:8px 0 0"><a class="btn btn-sm btn-secondary" id="view-proof" href="#" target="_blank" rel="noopener">View payment proof</a></p>' : ''}`
            : '<p class="small muted" style="margin:0">The customer has not submitted transfer details yet.</p>'}
          ${!demo ? `<button class="btn btn-sm" type="button" style="margin-top:8px" data-confirm-transfer="${escapeHtml(o.id)}">Confirm transfer received</button>
          <p class="tiny muted" style="margin:4px 0 0">Only confirm after the money is in ${o.payment_method === 'vendor_direct' ? 'your account' : 'the JOVAN account'}.</p>` : ''}` : ''}
      </div>
    </div>`;

  $('#order-dialog').showModal();

  if (o.payment_proof_path) {
    const { data } = await supabase.storage.from('payment-proofs').createSignedUrl(o.payment_proof_path, 3600);
    if (data?.signedUrl) document.querySelector('#view-proof')?.setAttribute('href', data.signedUrl);
  }

  document.querySelectorAll('[data-next]').forEach((sel) => sel.addEventListener('change', async () => {
    if (!sel.value) return;
    sel.disabled = true;
    const { error } = await supabase.from('order_items').update({ fulfillment_status: sel.value }).eq('id', sel.dataset.next);
    if (error) { toast(error.message, 'error'); sel.disabled = false; sel.value = ''; return; }
    toast('Fulfilment updated.', 'success');
    $('#order-dialog').close();
    await load();
  }));

  document.querySelectorAll('[data-confirm-transfer]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Confirm the transfer is in the account?')) return;
    b.disabled = true;
    try {
      await api('/api/vendor?action=confirm-transfer', { method: 'POST', body: { order_id: b.dataset.confirmTransfer } });
      toast('Payment confirmed.', 'success');
      $('#order-dialog').close();
      await load();
    } catch (err) {
      toast(err.message, 'error');
      b.disabled = false;
    }
  }));
}

// Start after every declaration so nothing is used before initialization.
if (ctx?.vendor) init(); else if (ctx) location.replace('vendor-dashboard.html');
