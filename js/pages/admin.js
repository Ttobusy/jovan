import { supabase } from '../supabase.js';
import { api } from '../api.js';
import { requireRole } from '../auth.js';
import { $, escapeHtml, formatDate, statusClass, statusLabel, toast, emptyState } from '../ui.js';
import { formatNaira, parseNairaInput } from '../money.js';

const me = await requireRole(['admin']);
let vendors = [];
let orders = [];
let reviews = [];
let categories = [];
let settings = [];
let customers = [];
let payouts = [];
let tickets = [];
let discounts = [];
let aiSessions = [];
let auditLogs = [];
let commissionCharges = [];
let authUsers = [];
let bundles = [];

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
  $('#admin-discount-form').addEventListener('submit', createAdminDiscount);
  loadAll();
}

async function loadAll() {
  const [v, o, r, c, s, cu, pay, sup, dis, ai, aud, cm, bs] = await Promise.all([
    supabase.from('vendors').select('id, name, slug, status, plan, commission_override_bps, featured_until, created_at').order('created_at', { ascending: false }),
    supabase.from('orders').select('id, order_number, customer_name, status, payment_status, total_kobo, paystack_reference, created_at, payment_method, manual_payment_submitted_at, manual_payment_sender, manual_payment_ref, payment_proof_path').order('created_at', { ascending: false }).limit(100),
    supabase.from('reviews').select('id, rating, title, body, status, created_at, products(title), vendors(name)').eq('status', 'pending').order('created_at'),
    supabase.from('categories').select('id, name, slug, commission_bps').order('position'),
    supabase.from('platform_settings').select('key, value').in('key', ['pricing', 'public_site', 'commission_notice', 'payment_details']),
    supabase.from('profiles').select('id, full_name, phone, role, created_at').order('created_at', { ascending: false }).limit(100),
    supabase.from('payouts').select('id, vendor_id, amount_kobo, status, paystack_transfer_code, created_at, vendors(name)').order('created_at', { ascending: false }).limit(100),
    supabase.from('support_tickets').select('id, name, email, subject, message, status, created_at').order('created_at', { ascending: false }).limit(100),
    supabase.from('discount_codes').select('*, vendors(name)').order('created_at', { ascending: false }).limit(100),
    supabase.from('ai_sessions').select('id, prompt, template, status, created_at, vendors(name)').order('created_at', { ascending: false }).limit(50),
    supabase.from('audit_logs').select('id, action, entity, entity_id, actor_id, created_at').order('created_at', { ascending: false }).limit(100),
    supabase.from('commission_charges').select('id, amount_kobo, status, created_at, paid_at, vendors(name), orders(order_number)').order('created_at', { ascending: false }).limit(100),
    supabase.from('subscriptions').select('id, plan, status, amount_kobo, benefits, current_period_end, created_at, account_id, submitted_reference, submitted_at, profiles(full_name)').not('account_id', 'is', null).order('created_at', { ascending: false }).limit(100)
  ]);
  vendors = v.data || []; orders = o.data || []; reviews = r.data || [];
  categories = c.data || []; settings = s.data || [];
  customers = cu.data || []; payouts = pay.data || []; tickets = sup.data || [];
  discounts = dis.data || []; aiSessions = ai.data || []; auditLogs = aud.data || [];
  commissionCharges = cm.data || [];
  bundles = bs.data || [];
  try { authUsers = (await api('/api/admin?action=list-auth-users', { method: 'POST', body: {} })).users || []; }
  catch { authUsers = []; }
  renderStats(); renderVendors(); renderOrders(); renderCustomers(); renderPayouts();
  renderReviews(); renderSupport(); renderDiscounts(); renderAI(); renderAudit(); renderCommission(); renderBundles(); renderSettings();
}

function renderBundles() {
  $('#bundles-table').innerHTML = !bundles.length
    ? emptyState('No bundle activity yet.', 'Requests appear here when an account asks for Pro or Featured.')
    : `<div class="table-wrap"><table class="data">
      <thead><tr><th>Account</th><th>Bundle</th><th class="num">Amount</th><th>Reference</th><th>Status</th><th>Ends</th><th>Requested</th><th>Actions</th></tr></thead>
      <tbody>${bundles.map((b) => `<tr>
        <td>${escapeHtml(b.profiles?.full_name || 'Account')}</td>
        <td><span class="badge badge-info">${escapeHtml(b.plan)}</span></td>
        <td class="num">${formatNaira(b.amount_kobo)}</td>
        <td class="small muted">${escapeHtml(b.submitted_reference || '—')}</td>
        <td><span class="badge ${b.status === 'active' ? 'badge-paid' : b.status === 'pending' ? 'badge-pending' : 'badge-cancelled'}">${escapeHtml(b.status)}</span></td>
        <td>${b.current_period_end && b.status === 'active' ? formatDate(b.current_period_end) : '—'}</td>
        <td>${formatDate(b.created_at)}</td>
        <td class="table-actions">
          ${b.status === 'pending' ? `<button class="btn btn-sm" data-bundle-activate="${b.id}">Activate</button>
            <button class="btn btn-sm btn-ghost" data-bundle-reject="${b.id}">Reject</button>` : '—'}
        </td></tr>`).join('')}</tbody></table></div>`;

  document.querySelectorAll('[data-bundle-activate]').forEach((btn) => btn.addEventListener('click', () => {
    if (!confirm('Activate this bundle? Only do this after the payment is received.')) return;
    adminAction('activate-bundle', { subscription_id: btn.dataset.bundleActivate }, 'Bundle activated.');
  }));
  document.querySelectorAll('[data-bundle-reject]').forEach((btn) => btn.addEventListener('click', () => {
    if (!confirm('Reject this bundle request?')) return;
    adminAction('reject-bundle', { subscription_id: btn.dataset.bundleReject }, 'Request rejected.');
  }));
}

function renderCommission() {
  $('#commission-table').innerHTML = !commissionCharges.length
    ? emptyState('No commission charges.', 'They are created when a vendor confirms a direct payment.')
    : `<div class="table-wrap"><table class="data">
      <thead><tr><th>Store</th><th>Order</th><th class="num">Commission</th><th>Status</th><th>Date</th><th>Actions</th></tr></thead>
      <tbody>${commissionCharges.map((c) => `<tr>
        <td>${escapeHtml(c.vendors?.name || '—')}</td>
        <td>${escapeHtml(c.orders?.order_number || '—')}</td>
        <td class="num">${formatNaira(c.amount_kobo)}</td>
        <td><span class="badge ${c.status === 'paid' ? 'badge-paid' : c.status === 'waived' ? 'badge-info' : 'badge-pending'}">${escapeHtml(c.status)}</span></td>
        <td>${formatDate(c.created_at)}</td>
        <td class="table-actions">${c.status === 'due' ? `<button class="btn btn-sm" data-commission-paid="${c.id}">Mark paid</button>` : '—'}</td>
      </tr>`).join('')}</tbody></table></div>`;
  document.querySelectorAll('[data-commission-paid]').forEach((b) => b.addEventListener('click', () => {
    if (!confirm('Only mark this paid after you have collected the commission from the vendor. Continue?')) return;
    adminAction('mark-commission-paid', { charge_id: b.dataset.commissionPaid }, 'Commission marked paid.');
  }));
}

function renderCustomers() {
  const unconfirmed = authUsers.filter((u) => !u.email_confirmed_at);
  const authBlock = authUsers.length
    ? `<h3 style="margin-top:24px">Sign-in accounts (${authUsers.length}) · ${unconfirmed.length} unconfirmed</h3>
       <p class="small muted">Use Confirm when someone cannot get their confirmation email.</p>
       <div class="table-wrap"><table class="data">
         <thead><tr><th>Email</th><th>Status</th><th>Created</th><th>Last sign-in</th><th>Actions</th></tr></thead>
         <tbody>${authUsers.map((u) => `<tr>
           <td>${escapeHtml(u.email || '—')}</td>
           <td>${u.email_confirmed_at ? '<span class="badge badge-paid">Confirmed</span>' : '<span class="badge badge-pending">Unconfirmed</span>'}</td>
           <td>${formatDate(u.created_at)}</td>
           <td>${u.last_sign_in_at ? formatDate(u.last_sign_in_at, true) : 'Never'}</td>
           <td class="table-actions">${u.email_confirmed_at ? '—' : `<button class="btn btn-sm" data-confirm-email="${u.id}">Confirm</button>`}</td>
         </tr>`).join('')}</tbody></table></div>`
    : '';

  $('#customers-table').innerHTML = (!customers.length
    ? emptyState('No accounts yet.', 'Customers appear here when they sign up.')
    : `<div class="table-wrap"><table class="data">
      <thead><tr><th>Name</th><th>Phone</th><th>Role</th><th>Joined</th></tr></thead>
      <tbody>${customers.map((c) => `<tr>
        <td>${escapeHtml(c.full_name || 'Unnamed')}</td>
        <td>${escapeHtml(c.phone || '—')}</td>
        <td><span class="badge badge-info">${escapeHtml(c.role)}</span></td>
        <td>${formatDate(c.created_at)}</td></tr>`).join('')}</tbody></table></div>`) + authBlock;

  document.querySelectorAll('[data-confirm-email]').forEach((b) => b.addEventListener('click', () => {
    if (!confirm('Confirm this email address? The person can then sign in.')) return;
    adminAction('confirm-user-email', { user_id: b.dataset.confirmEmail }, 'Email confirmed.');
  }));
}

function renderPayouts() {
  $('#payouts-table').innerHTML = !payouts.length
    ? emptyState('No settlements yet.', 'They are created after delivery and the release window.')
    : `<div class="table-wrap"><table class="data">
      <thead><tr><th>Store</th><th class="num">Amount</th><th>Status</th><th>Created</th><th>Transfer</th><th>Actions</th></tr></thead>
      <tbody>${payouts.map((p) => `<tr>
        <td>${escapeHtml(p.vendors?.name || '—')}</td>
        <td class="num">${formatNaira(p.amount_kobo)}</td>
        <td><span class="badge ${statusClass(p.status)}">${statusLabel(p.status)}</span></td>
        <td>${formatDate(p.created_at)}</td>
        <td class="small muted">${escapeHtml(p.paystack_transfer_code || '—')}</td>
        <td class="table-actions">${p.status !== 'paid' ? `<button class="btn btn-sm" data-payout-paid="${p.id}">Mark paid</button>` : '—'}</td></tr>`).join('')}</tbody></table></div>`;
  document.querySelectorAll('[data-payout-paid]').forEach((b) => b.addEventListener('click', () => {
    if (!confirm('Only mark paid after the vendor has received the bank transfer. Continue?')) return;
    adminAction('mark-payout-paid', { payout_id: b.dataset.payoutPaid }, 'Payout marked paid.');
  }));
}

function renderSupport() {
  $('#support-table').innerHTML = !tickets.length
    ? emptyState('No support messages.', 'Messages from the support form appear here.')
    : `<div class="table-wrap"><table class="data">
      <thead><tr><th>From</th><th>Subject</th><th>Message</th><th>Status</th><th>Date</th></tr></thead>
      <tbody>${tickets.map((t) => `<tr>
        <td>${escapeHtml(t.name || '')}<div class="small muted">${escapeHtml(t.email)}</div></td>
        <td>${escapeHtml(t.subject)}</td>
        <td class="small" style="max-width:320px">${escapeHtml((t.message || '').slice(0, 160))}${(t.message || '').length > 160 ? '…' : ''}</td>
        <td><select data-ticket="${t.id}" aria-label="Ticket status" style="min-height:32px;width:auto;padding:2px 6px;font-size:.8rem">
          ${['open', 'in_progress', 'resolved', 'closed'].map((s) => `<option value="${s}"${s === t.status ? ' selected' : ''}>${statusLabel(s)}</option>`).join('')}
        </select></td>
        <td>${formatDate(t.created_at)}</td></tr>`).join('')}</tbody></table></div>`;
  document.querySelectorAll('[data-ticket]').forEach((sel) => sel.addEventListener('change', async () => {
    const { error } = await supabase.from('support_tickets').update({ status: sel.value }).eq('id', sel.dataset.ticket);
    toast(error ? error.message : 'Ticket updated.', error ? 'error' : 'success');
  }));
}

function renderDiscounts() {
  $('#discounts-table').innerHTML = !discounts.length
    ? emptyState('No discount codes.', 'Create one above.')
    : `<div class="table-wrap"><table class="data">
      <thead><tr><th>Code</th><th>Made by</th><th>Discount</th><th class="num">Uses</th><th>Status</th><th>Created</th><th>Actions</th></tr></thead>
      <tbody>${discounts.map((d) => `<tr>
        <td><strong>${escapeHtml(d.code)}</strong></td>
        <td>${d.vendor_id ? escapeHtml(d.vendors?.name || 'A vendor') : '<span class="badge badge-info">JOVAN</span>'}</td>
        <td>${d.kind === 'percent' ? `${d.value}%` : formatNaira(d.value)}</td>
        <td class="num">${d.uses}${d.max_uses ? ` / ${d.max_uses}` : ''}</td>
        <td><span class="badge ${d.active ? 'badge-paid' : 'badge-failed'}">${d.active ? 'Active' : 'Off'}</span></td>
        <td>${formatDate(d.created_at)}</td>
        <td class="table-actions"><button class="btn btn-sm btn-danger" data-discount-delete="${escapeHtml(d.code)}">Delete</button></td></tr>`).join('')}</tbody></table></div>`;
  document.querySelectorAll('[data-discount-delete]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm(`Delete ${b.dataset.discountDelete}?`)) return;
    const { error } = await supabase.from('discount_codes').delete().eq('code', b.dataset.discountDelete);
    toast(error ? error.message : 'Code deleted.', error ? 'error' : 'success');
    if (!error) loadAll();
  }));
}

async function createAdminDiscount(e) {
  e.preventDefault();
  const kind = $('#ad-kind').value;
  const raw = $('#ad-value').value;
  const value = kind === 'percent' ? Number(raw) : parseNairaInput(raw);
  if (!value || value < 1) return toast('Enter a valid value.', 'error');
  const { error } = await supabase.from('discount_codes').insert({
    code: $('#ad-code').value.trim().toUpperCase(), kind, value,
    max_uses: $('#ad-max').value ? Number($('#ad-max').value) : null
  });
  if (error) return toast(error.code === '23505' ? 'That code exists.' : error.message, 'error');
  e.target.reset();
  toast('Code created.', 'success');
  loadAll();
}

function renderAI() {
  $('#ai-table').innerHTML = !aiSessions.length
    ? emptyState('No AI drafts yet.', 'Vendor AI Studio drafts appear here.')
    : `<div class="table-wrap"><table class="data">
      <thead><tr><th>Store</th><th>Prompt</th><th>Template</th><th>Status</th><th>Date</th></tr></thead>
      <tbody>${aiSessions.map((a) => `<tr>
        <td>${escapeHtml(a.vendors?.name || '—')}</td>
        <td class="small" style="max-width:360px">${escapeHtml((a.prompt || '').slice(0, 140))}</td>
        <td>${escapeHtml(a.template || '—')}</td>
        <td><span class="badge ${statusClass(a.status)}">${statusLabel(a.status)}</span></td>
        <td>${formatDate(a.created_at)}</td></tr>`).join('')}</tbody></table></div>`;
}

function renderAudit() {
  $('#audit-table').innerHTML = !auditLogs.length
    ? emptyState('Nothing logged yet.', 'Admin actions are recorded here.')
    : `<div class="table-wrap"><table class="data">
      <thead><tr><th>Action</th><th>Entity</th><th>Entity ID</th><th>Date</th></tr></thead>
      <tbody>${auditLogs.map((a) => `<tr>
        <td>${escapeHtml(a.action)}</td>
        <td>${escapeHtml(a.entity || '—')}</td>
        <td class="small muted">${escapeHtml(String(a.entity_id || '—').slice(0, 40))}</td>
        <td>${formatDate(a.created_at, true)}</td></tr>`).join('')}</tbody></table></div>`;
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
          ${['manual_transfer', 'vendor_direct'].includes(o.payment_method) ? `<div class="small muted">${o.payment_method === 'vendor_direct' ? 'Direct to vendor · ' : ''}${o.manual_payment_submitted_at ? `Transfer: ${escapeHtml(o.manual_payment_sender || 'submitted')}` : 'Transfer: not submitted'}</div>` : ''}</td>
        <td class="num">${formatNaira(o.total_kobo)}</td>
        <td>${formatDate(o.created_at)}</td>
        <td class="table-actions">
          ${o.payment_proof_path ? `<button class="btn btn-sm btn-secondary" data-proof="${o.id}">Proof</button>` : ''}
          ${o.payment_status === 'success' && ['manual_transfer', 'vendor_direct'].includes(o.payment_method) ? `<button class="btn btn-sm btn-danger" data-refund-transfer="${o.id}">Record refund</button>` : ''}
          ${o.payment_status === 'success' && o.payment_method === 'paystack' ? `<button class="btn btn-sm btn-danger" data-refund="${o.id}">Refund</button>` : ''}
          ${['manual_transfer', 'vendor_direct'].includes(o.payment_method) && o.payment_status !== 'success' && o.manual_payment_submitted_at
            ? `<button class="btn btn-sm" data-confirm-transfer="${o.id}">Confirm transfer</button>
               <button class="btn btn-sm btn-ghost" data-reject-transfer="${o.id}">Reject</button>` : ''}
        </td>
      </tr>`).join('')}</tbody></table></div>`;

  document.querySelectorAll('[data-refund]').forEach((b) => b.addEventListener('click', () => {
    if (!confirm('Refund this order through Paystack?')) return;
    adminAction('refund-order', { order_id: b.dataset.refund }, 'Refund requested.');
  }));
  document.querySelectorAll('[data-proof]').forEach((b) => b.addEventListener('click', async () => {
    const order = orders.find((o) => o.id === b.dataset.proof);
    if (!order?.payment_proof_path) return;
    const { data, error } = await supabase.storage.from('payment-proofs').createSignedUrl(order.payment_proof_path, 600);
    if (error || !data?.signedUrl) return toast(error?.message || 'Could not open proof', 'error');
    window.open(data.signedUrl, '_blank', 'noopener');
  }));
  document.querySelectorAll('[data-refund-transfer]').forEach((b) => b.addEventListener('click', () => {
    if (!confirm('Record a refund for this bank-transfer order? Only do this after sending the money back from the JOVAN account.')) return;
    adminAction('refund-transfer', { order_id: b.dataset.refundTransfer }, 'Refund recorded.');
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
