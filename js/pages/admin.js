import { supabase } from '../supabase.js';
import { api } from '../api.js';
import { requireRole } from '../auth.js';
import { $, escapeHtml, formatDate, statusClass, statusLabel, toast, emptyState } from '../ui.js';
import { formatNaira } from '../money.js';

const me = await requireRole(['admin']);
let vendors = [];
let orders = [];
let reviews = [];
let categories = [];
let settings = [];

if (me) {
  init();
}

function sectionFromHash() {
  const name = (location.hash || '#overview').slice(1);
  document.querySelectorAll('[data-admin-section]').forEach((s) => { s.hidden = s.dataset.adminSection !== name; });
}

function init() {
  sectionFromHash();
  window.addEventListener('hashchange', sectionFromHash);
  $('#refresh').addEventListener('click', () => loadAll());
  $('#release-payouts').addEventListener('click', () => adminAction('release-payouts', {}, 'Settlements released.'));
  loadAll();
}

async function loadAll() {
  const [v, o, r, c, s] = await Promise.all([
    supabase.from('vendors').select('id, name, slug, status, plan, commission_override_bps, featured_until, created_at').order('created_at', { ascending: false }),
    supabase.from('orders').select('id, order_number, customer_name, status, payment_status, total_kobo, paystack_reference, created_at, payment_method, manual_payment_submitted_at, manual_payment_sender, manual_payment_ref').order('created_at', { ascending: false }).limit(100),
    supabase.from('reviews').select('id, rating, title, body, status, created_at, products(title), vendors(name)').eq('status', 'pending').order('created_at'),
    supabase.from('categories').select('id, name, slug, commission_bps').order('position'),
    supabase.from('platform_settings').select('key, value').in('key', ['pricing', 'public_site', 'commission_notice', 'payment_details'])
  ]);
  vendors = v.data || []; orders = o.data || []; reviews = r.data || [];
  categories = c.data || []; settings = s.data || [];
  renderStats(); renderVendors(); renderOrders(); renderReviews(); renderSettings();
}

function renderStats() {
  const paid = orders.filter((o) => o.payment_status === 'success');
  const gmv = paid.reduce((n, o) => n + Number(o.total_kobo), 0);
  $('#admin-stats').innerHTML = `
    <div class="stat"><span>Vendors</span><strong>${vendors.length}</strong></div>
    <div class="stat"><span>Published stores</span><strong>${vendors.filter((v) => v.status === 'published').length}</strong></div>
    <div class="stat"><span>Paid orders</span><strong>${paid.length}</strong></div>
    <div class="stat"><span>Paid GMV</span><strong>${formatNaira(gmv)}</strong></div>`;
}

function renderVendors() {
  $('#vendors-table').innerHTML = !vendors.length
    ? emptyState('No vendors yet.', 'Stores appear here as soon as they are created.')
    : `<div class="table-wrap"><table class="data">
      <thead><tr><th>Store</th><th>Status</th><th>Plan</th><th class="num">Override</th><th>Joined</th><th>Actions</th></tr></thead>
      <tbody>${vendors.map((v) => `<tr>
        <td><strong>${escapeHtml(v.name)}</strong><div class="small muted">${escapeHtml(v.slug)}</div></td>
        <td><span class="badge ${statusClass(v.status)}">${statusLabel(v.status)}</span></td>
        <td><span class="badge badge-info">${escapeHtml(v.plan)}</span></td>
        <td class="num">${v.commission_override_bps === null ? '—' : `${(v.commission_override_bps / 100).toFixed(2)}%`}</td>
        <td>${formatDate(v.created_at)}</td>
        <td class="table-actions">
          ${v.status === 'published'
            ? `<button class="btn btn-sm btn-ghost" data-suspend="${v.id}">Suspend</button>`
            : `<button class="btn btn-sm" data-publish="${v.id}">Publish</button>`}
          <select data-plan="${v.id}" aria-label="Set plan" style="min-height:32px;width:auto;padding:2px 6px;font-size:.8rem">
            ${['free', 'pro', 'featured'].map((p) => `<option${p === v.plan ? ' selected' : ''}>${p}</option>`).join('')}
          </select>
          <button class="btn btn-sm btn-secondary" data-override="${v.id}">Rate</button>
        </td></tr>`).join('')}</tbody></table></div>`;

  document.querySelectorAll('[data-publish]').forEach((b) => b.addEventListener('click', () => adminAction('publish-vendor', { vendor_id: b.dataset.publish }, 'Store published.')));
  document.querySelectorAll('[data-suspend]').forEach((b) => b.addEventListener('click', () => {
    if (confirm('Suspend this store?')) adminAction('suspend-vendor', { vendor_id: b.dataset.suspend }, 'Store suspended.');
  }));
  document.querySelectorAll('[data-plan]').forEach((sel) => sel.addEventListener('change', () => adminAction('set-plan', { vendor_id: sel.dataset.plan, plan: sel.value }, 'Plan updated.')));
  document.querySelectorAll('[data-override]').forEach((b) => b.addEventListener('click', () => {
    const raw = prompt('Commission override in percent (blank to clear):');
    if (raw === null) return;
    const bps = raw.trim() === '' ? null : Math.round(Number(raw) * 100);
    if (bps !== null && (!Number.isFinite(bps) || bps < 0 || bps > 10000)) return toast('Enter 0–100.', 'error');
    adminAction('set-commission-override', { vendor_id: b.dataset.override, bps }, 'Commission updated.');
  }));
}

function renderOrders() {
  $('#orders-table').innerHTML = !orders.length
    ? emptyState('No orders yet.', 'Orders appear here after checkout.')
    : `<div class="table-wrap"><table class="data">
      <thead><tr><th>Order</th><th>Customer</th><th>Status</th><th>Payment</th><th class="num">Total</th><th>Date</th><th>Actions</th></tr></thead>
      <tbody>${orders.map((o) => `<tr>
        <td>${escapeHtml(o.order_number)}</td>
        <td>${escapeHtml(o.customer_name || 'Customer')}</td>
        <td><span class="badge ${statusClass(o.status)}">${statusLabel(o.status)}</span></td>
        <td><span class="badge ${statusClass(o.payment_status)}">${statusLabel(o.payment_status)}</span>
          ${o.payment_method === 'manual_transfer' ? `<div class="small muted">${o.manual_payment_submitted_at ? `Transfer: ${escapeHtml(o.manual_payment_sender || 'submitted')}` : 'Transfer: not submitted'}</div>` : ''}</td>
        <td class="num">${formatNaira(o.total_kobo)}</td>
        <td>${formatDate(o.created_at)}</td>
        <td class="table-actions">
          ${o.payment_status === 'success' ? `<button class="btn btn-sm btn-danger" data-refund="${o.id}">Refund</button>` : ''}
          ${o.payment_method === 'manual_transfer' && o.payment_status !== 'success' && o.manual_payment_submitted_at
            ? `<button class="btn btn-sm" data-confirm-transfer="${o.id}">Confirm transfer</button>
               <button class="btn btn-sm btn-ghost" data-reject-transfer="${o.id}">Reject</button>` : ''}
        </td>
      </tr>`).join('')}</tbody></table></div>`;

  document.querySelectorAll('[data-refund]').forEach((b) => b.addEventListener('click', () => {
    if (!confirm('Refund this order through Paystack?')) return;
    adminAction('refund-order', { order_id: b.dataset.refund }, 'Refund requested.');
  }));
  document.querySelectorAll('[data-confirm-transfer]').forEach((b) => b.addEventListener('click', () => {
    if (!confirm('Confirm the transfer is in the JOVAN account?')) return;
    adminAction('confirm-transfer', { order_id: b.dataset.confirmTransfer }, 'Payment confirmed.');
  }));
  document.querySelectorAll('[data-reject-transfer]').forEach((b) => b.addEventListener('click', () => {
    const reason = prompt('Reason for rejecting (shown to the customer):');
    if (!reason?.trim()) return;
    adminAction('reject-transfer', { order_id: b.dataset.rejectTransfer, reason: reason.trim() }, 'Transfer rejected.');
  }));
}

function renderReviews() {
  $('#reviews-table').innerHTML = !reviews.length
    ? emptyState('Nothing to moderate.', 'New reviews wait here before they go public.')
    : `<div class="table-wrap"><table class="data">
      <thead><tr><th>Product</th><th>Rating</th><th>Review</th><th>Date</th><th>Actions</th></tr></thead>
      <tbody>${reviews.map((r) => `<tr>
        <td>${escapeHtml(r.products?.title || '—')}<div class="small muted">${escapeHtml(r.vendors?.name || '')}</div></td>
        <td>${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</td>
        <td style="max-width:340px">${r.title ? `<strong>${escapeHtml(r.title)}</strong><br>` : ''}${escapeHtml(r.body || '')}</td>
        <td>${formatDate(r.created_at)}</td>
        <td class="table-actions">
          <button class="btn btn-sm" data-review="${r.id}" data-status="published">Publish</button>
          <button class="btn btn-sm btn-ghost" data-review="${r.id}" data-status="rejected">Reject</button>
        </td></tr>`).join('')}</tbody></table></div>`;
  document.querySelectorAll('[data-review]').forEach((b) => b.addEventListener('click', () =>
    adminAction('moderate-review', { review_id: b.dataset.review, status: b.dataset.status }, 'Review updated.')));
}

function renderSettings() {
  $('#rates-table').innerHTML = `<div class="table-wrap"><table class="data">
    <thead><tr><th>Category</th><th>Slug</th><th class="num">Rate (%)</th><th></th></tr></thead>
    <tbody>${categories.map((c) => `<tr>
      <td>${escapeHtml(c.name)}</td><td class="small muted">${escapeHtml(c.slug)}</td>
      <td class="num"><input type="number" step="0.01" min="0" max="100" value="${(c.commission_bps / 100).toFixed(2)}" data-rate="${c.id}" style="max-width:100px" aria-label="Rate for ${escapeHtml(c.name)}"></td>
      <td><button class="btn btn-sm btn-secondary" data-save-rate="${c.id}">Save</button></td>
    </tr>`).join('')}</tbody></table></div>`;
  document.querySelectorAll('[data-save-rate]').forEach((b) => b.addEventListener('click', () => {
    const input = document.querySelector(`[data-rate="${b.dataset.saveRate}"]`);
    adminAction('update-category-rate', { category_id: b.dataset.saveRate, bps: Math.round(Number(input.value) * 100) }, 'Rate updated.');
  }));

  $('#settings-editors').innerHTML = settings.map((s) => `
    <form class="card" data-setting="${s.key}">
      <h3 class="mt-0">${escapeHtml(s.key)}</h3>
      <div class="field"><label for="setting-${s.key}">JSON value</label>
        <textarea id="setting-${s.key}" style="min-height:180px;font-family:ui-monospace,Consolas,monospace;font-size:.8rem">${escapeHtml(JSON.stringify(s.value, null, 2))}</textarea>
      </div>
      <button class="btn btn-sm" type="submit">Save ${escapeHtml(s.key)}</button>
    </form>`).join('');

  document.querySelectorAll('[data-setting]').forEach((form) => form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const key = form.dataset.setting;
    let value;
    try { value = JSON.parse(form.querySelector('textarea').value); }
    catch { return toast('That is not valid JSON.', 'error'); }
    adminAction('update-settings', { key, value }, 'Setting saved.');
  }));
}

async function adminAction(action, body, successMessage) {
  try {
    await api(`/api/admin?action=${encodeURIComponent(action)}`, { method: 'POST', body });
    toast(successMessage, 'success');
    await loadAll();
  } catch (err) {
    toast(err.message, 'error');
  }
}
