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
let feedback = [];
let grantAccount = null;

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
  $('#bundle-code-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = $('#bundle-code-input').value.trim().toUpperCase();
    if (!code) return;
    const found = bundles.find((b) => (b.payment_code || '').toUpperCase() === code);
    if (found) openReport('bundle', found.id);
    else toast('No bundle matches that code.', 'error');
  });

  $('#grant-search')?.addEventListener('input', async () => {
    const q = $('#grant-search').value.trim().replace(/[%_]/g, '');
    if (q.length < 2) { $('#grant-results').innerHTML = ''; return; }
    const { data } = await supabase.from('profiles').select('id, full_name, role').ilike('full_name', `%${q}%`).limit(8);
    $('#grant-results').innerHTML = (data || []).length
      ? data.map((p) => `<button class="chip" type="button" data-grant-pick="${p.id}" data-name="${escapeHtml(p.full_name || 'Unnamed')}">${escapeHtml(p.full_name || 'Unnamed')} · ${escapeHtml(p.role)}</button>`).join('')
      : '<span class="small muted">No match.</span>';
    document.querySelectorAll('[data-grant-pick]').forEach((b) => b.addEventListener('click', () => {
      grantAccount = { id: b.dataset.grantPick, name: b.dataset.name };
      $('#grant-selected').innerHTML = `Selected: <strong>${escapeHtml(grantAccount.name)}</strong>`;
      $('#grant-submit').disabled = false;
    }));
  });

  $('#grant-submit')?.addEventListener('click', () => {
    if (!grantAccount) return;
    if (!confirm(`Grant the ${$('#grant-plan').value} bundle to ${grantAccount.name}?`)) return;
    adminAction('grant-bundle', {
      account_id: grantAccount.id,
      plan: $('#grant-plan').value,
      reason: $('#grant-reason').value.trim()
    }, 'Bundle granted.');
  });
  $('#report-close').addEventListener('click', () => $('#report-dialog').close());
  $('#report-dialog').addEventListener('click', (e) => { if (e.target.id === 'report-dialog') e.target.close(); });
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-report]');
    if (!btn) return;
    const [kind, id] = btn.dataset.report.split(':');
    openReport(kind, id);
  });
  loadAll();
}

async function loadAll() {
  const [v, o, r, c, s, cu, pay, sup, dis, ai, aud, cm, bs, fb] = await Promise.all([
    supabase.from('vendors').select('id, name, slug, status, plan, commission_override_bps, featured_until, created_at').order('created_at', { ascending: false }),
    supabase.from('orders').select('id, order_number, customer_id, customer_name, customer_email, customer_phone, delivery_address, status, payment_status, total_kobo, paystack_reference, created_at, payment_method, manual_payment_submitted_at, manual_payment_sender, manual_payment_ref, payment_proof_path').order('created_at', { ascending: false }).limit(100),
    supabase.from('reviews').select('id, rating, title, body, status, created_at, products(title), vendors(name)').eq('status', 'pending').order('created_at'),
    supabase.from('categories').select('id, name, slug, commission_bps').order('position'),
    supabase.from('platform_settings').select('key, value').in('key', ['pricing', 'public_site', 'commission_notice', 'payment_details']),
    supabase.from('profiles').select('id, full_name, phone, role, created_at').order('created_at', { ascending: false }).limit(100),
    supabase.from('payouts').select('id, vendor_id, amount_kobo, status, paystack_transfer_code, created_at, vendors(name)').order('created_at', { ascending: false }).limit(100),
    supabase.from('support_tickets').select('id, name, email, subject, message, status, created_at').order('created_at', { ascending: false }).limit(100),
    supabase.from('discount_codes').select('*, vendors(name)').order('created_at', { ascending: false }).limit(100),
    supabase.from('ai_sessions').select('id, prompt, template, status, created_at, vendors(name)').order('created_at', { ascending: false }).limit(50),
    supabase.from('audit_logs').select('id, action, entity, entity_id, actor_id, created_at, after').order('created_at', { ascending: false }).limit(100),
    supabase.from('commission_charges').select('id, amount_kobo, status, created_at, paid_at, vendors(name), orders(order_number)').order('created_at', { ascending: false }).limit(100),
    supabase.from('subscriptions').select('id, plan, status, amount_kobo, benefits, current_period_end, created_at, account_id, submitted_reference, submitted_at, submitted_proof_path, submitted_amount_kobo, payment_code, profiles(full_name)').not('account_id', 'is', null).order('created_at', { ascending: false }).limit(100),
    supabase.from('platform_feedback').select('id, created_at, rating, kind, area, body, contact_email, status, page, user_id').order('created_at', { ascending: false }).limit(100)
  ]);
  vendors = v.data || []; orders = o.data || []; reviews = r.data || [];
  categories = c.data || []; settings = s.data || [];
  customers = cu.data || []; payouts = pay.data || []; tickets = sup.data || [];
  discounts = dis.data || []; aiSessions = ai.data || []; auditLogs = aud.data || [];
  commissionCharges = cm.data || [];
  bundles = bs.data || [];
  feedback = fb?.data || [];
  try { authUsers = (await api('/api/admin?action=list-auth-users', { method: 'POST', body: {} })).users || []; }
  catch { authUsers = []; }
  renderStats(); renderVendors(); renderOrders(); renderCustomers(); renderPayouts();
  renderReviews(); renderFeedback(); renderSupport(); renderDiscounts(); renderAI(); renderAudit(); renderCommission(); renderBundles(); renderSettings();

  try {
    const { data: money } = await supabase.rpc('admin_finance_summary');
    renderMoney(money?.[0] || null);
  } catch { renderMoney(null); }
  renderFinance();
}

function renderMoney(f) {
  const box = $('#finance-money');
  if (!box) return;
  if (!f) { box.innerHTML = '<p class="small muted">Money summary unavailable.</p>'; return; }
  const rows = [
    ['Paid orders', f.paid_orders_kobo], ['Commission earned', f.commission_earned_kobo], ['Vendor share', f.vendor_net_kobo],
    ['Payouts paid', f.payouts_paid_kobo], ['Payouts pending', f.payouts_pending_kobo], ['Commission due', f.commission_due_kobo],
    ['Commission paid', f.commission_paid_kobo], ['Bundle revenue', f.bundle_revenue_kobo], ['Transfers awaiting', f.pending_transfers_kobo], ['Refunded', f.refunded_kobo]
  ];
  box.innerHTML = rows.map(([label, v]) => `<div class="stat"><span>${label}</span><strong>${formatNaira(v || 0)}</strong></div>`).join('');
}

function renderFinance() {
  const box = $('#finance-ledger');
  if (!box) return;
  const pendingBundles = bundles.filter((b) => b.status === 'pending');
  const activeBundles = bundles.filter((b) => b.status === 'active');
  const due = commissionCharges.filter((c) => c.status === 'due');
  const openPayouts = payouts.filter((p) => p.status !== 'paid');
  const awaiting = orders.filter((o) => o.payment_status === 'pending' && o.manual_payment_submitted_at);
  const sum = (list, key) => list.reduce((n, x) => n + Number(x[key] || 0), 0);

  const card = (title, meta, rows, href) => `
    <section class="card" style="padding:0;overflow:hidden">
      <div class="between" style="padding:12px 16px;border-bottom:1px solid var(--line)">
        <div><h3 style="margin:0">${title}</h3><span class="small muted">${meta}</span></div>
        <a class="btn btn-sm btn-secondary" href="${href}">Open</a>
      </div>
      ${rows.length
        ? `<table class="data" style="min-width:0"><tbody>${rows.map((r) => `<tr>${r}</tr>`).join('')}</tbody></table>`
        : '<p class="small muted" style="padding:12px 16px;margin:0">Nothing here.</p>'}
    </section>`;

  box.innerHTML = `<div class="grid grid-2">
    ${card('Bundles', `${pendingBundles.length} waiting · ${activeBundles.length} active`,
      pendingBundles.slice(0, 4).map((b) => `<td>${escapeHtml(b.plan)} · ${formatNaira(b.amount_kobo)}</td><td class="small muted">${escapeHtml(b.profiles?.full_name || 'Account')}</td><td class="num"><button class="btn btn-sm" data-bundle-activate="${b.id}">Activate</button></td>`),
      'admin.html#bundles')}
    ${card('Commission due', formatNaira(sum(due, 'amount_kobo')),
      due.slice(0, 4).map((c) => `<td>${escapeHtml(c.vendors?.name || 'Vendor')}</td><td class="small muted">${escapeHtml(c.orders?.order_number || '')}</td><td class="num">${formatNaira(c.amount_kobo)}</td>`),
      'admin.html#payouts')}
    ${card('Payouts open', formatNaira(sum(openPayouts, 'amount_kobo')),
      openPayouts.slice(0, 4).map((p) => `<td>${escapeHtml(p.vendors?.name || 'Vendor')}</td><td class="small muted">${escapeHtml(p.status)}</td><td class="num">${formatNaira(p.amount_kobo)}</td>`),
      'admin.html#payouts')}
    ${card('Transfers awaiting confirmation', formatNaira(sum(awaiting, 'total_kobo')),
      awaiting.slice(0, 4).map((o) => `<td>${escapeHtml(o.order_number)}</td><td class="small muted">${escapeHtml(o.manual_payment_sender || '')}</td><td class="num">${formatNaira(o.total_kobo)}</td>`),
      'admin.html#orders')}
  </div>`;

  box.querySelectorAll('[data-bundle-activate]').forEach((b) => b.addEventListener('click', () => {
    if (!confirm('Activate this bundle? Only after the payment is received.')) return;
    adminAction('activate-bundle', { subscription_id: b.dataset.bundleActivate }, 'Bundle activated.');
  }));
}

function renderBundles() {
  $('#bundles-table').innerHTML = !bundles.length
    ? emptyState('No bundle activity yet.', 'Requests appear here when an account asks for Pro or Featured.')
    : `<div class="table-wrap"><table class="data">
      <thead><tr><th>Account</th><th>Bundle</th><th class="num">Amount</th><th>Code</th><th>Reference</th><th>Status</th><th>Ends</th><th>Requested</th><th>Actions</th></tr></thead>
      <tbody>${bundles.map((b) => `<tr>
        <td>${escapeHtml(b.profiles?.full_name || 'Account')}</td>
        <td><button class="order-link" type="button" data-report="bundle:${b.id}"><span class="badge badge-info">${escapeHtml(b.plan)}</span></button></td>
        <td class="num">${formatNaira(b.amount_kobo)}</td>
        <td class="small">${b.payment_code ? `<code>${escapeHtml(b.payment_code)}</code>` : '—'}</td>
        <td class="small muted">${escapeHtml(b.submitted_reference || '—')}</td>
        <td><span class="badge ${b.status === 'active' ? 'badge-paid' : b.status === 'pending' ? 'badge-pending' : 'badge-cancelled'}">${escapeHtml(b.status)}</span></td>
        <td>${b.current_period_end && b.status === 'active' ? formatDate(b.current_period_end) : '—'}</td>
        <td>${formatDate(b.created_at)}</td>
        <td class="table-actions">
          ${b.status === 'pending'
            ? `<button class="btn btn-sm" data-bundle-activate="${b.id}">Activate</button>
               <button class="btn btn-sm btn-ghost" data-bundle-reject="${b.id}">Reject</button>`
            : b.status === 'active'
              ? `<button class="btn btn-sm btn-danger" data-bundle-revoke="${b.id}">Revoke</button>`
              : '—'}
        </td></tr>`).join('')}</tbody></table></div>`;

  document.querySelectorAll('[data-bundle-activate]').forEach((btn) => btn.addEventListener('click', () => {
    if (!confirm('Activate this bundle? Only do this after the payment is received.')) return;
    adminAction('activate-bundle', { subscription_id: btn.dataset.bundleActivate }, 'Bundle activated.');
  }));
  document.querySelectorAll('[data-bundle-reject]').forEach((btn) => btn.addEventListener('click', () => {
    if (!confirm('Reject this bundle request?')) return;
    adminAction('reject-bundle', { subscription_id: btn.dataset.bundleReject }, 'Request rejected.');
  }));
  document.querySelectorAll('[data-bundle-revoke]').forEach((btn) => btn.addEventListener('click', () => {
    if (!confirm('Revoke this bundle? The benefits stop immediately.')) return;
    adminAction('revoke-bundle', { subscription_id: btn.dataset.bundleRevoke }, 'Bundle revoked.');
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
  const byId = new Map(authUsers.map((u) => [u.id, u]));
  const rows = customers.map((c) => ({ ...c, email: byId.get(c.id)?.email || '', email_confirmed_at: byId.get(c.id)?.email_confirmed_at || null }));
  // Include auth users that don't have a profile row.
  authUsers.forEach((u) => { if (!rows.find((r) => r.id === u.id)) rows.push({ id: u.id, full_name: '', phone: '', role: 'account', created_at: u.created_at, email: u.email, email_confirmed_at: u.email_confirmed_at }); });
  const unconfirmed = rows.filter((u) => u.email && !u.email_confirmed_at);

  $('#customers-table').innerHTML = !rows.length
    ? emptyState('No accounts yet.', 'Customers appear here when they sign up.')
    : `<p class="small muted" style="margin-bottom:10px">${rows.length} account(s) · ${unconfirmed.length} unconfirmed email(s). Click "View" to see all details they submitted.</p>
      <div class="table-wrap"><table class="data">
      <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Role</th><th>Joined</th><th>Actions</th></tr></thead>
      <tbody>${rows.map((c) => `<tr>
        <td>${escapeHtml(c.full_name || 'Unnamed')}</td>
        <td>${c.email ? escapeHtml(c.email) : '<span class="muted">—</span>'}<div class="small">${c.email ? (c.email_confirmed_at ? '<span class="badge badge-paid">Confirmed</span>' : '<span class="badge badge-pending">Not confirmed</span>') : ''}</div></td>
        <td>${escapeHtml(c.phone || '—')}</td>
        <td><span class="badge badge-info">${escapeHtml(c.role || 'account')}</span></td>
        <td>${formatDate(c.created_at)}</td>
        <td class="table-actions">
          <button class="btn btn-sm btn-secondary" data-customer-view="${c.id}">View</button>
          ${c.email && !c.email_confirmed_at ? `<button class="btn btn-sm" data-confirm-email="${c.id}">Confirm</button>` : ''}
        </td></tr>`).join('')}</tbody></table></div>`;

  document.querySelectorAll('[data-confirm-email]').forEach((b) => b.addEventListener('click', () => {
    if (!confirm('Confirm this email address? The person can then sign in.')) return;
    adminAction('confirm-user-email', { user_id: b.dataset.confirmEmail }, 'Email confirmed.');
  }));
  document.querySelectorAll('[data-customer-view]').forEach((b) => b.addEventListener('click', () => openReport('customer', b.dataset.customerView)));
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

// ── Full report panel (opened from any tab) ─────────────────────────────
async function openReport(kind, id) {
  const dialog = $('#report-dialog');
  const body = $('#report-body');
  const field = (k, v) => `<div class="order-line"><span>${escapeHtml(k)}</span><span style="text-align:right;max-width:60%">${v}</span></div>`;
  const copyBtn = (v) => `<code>${escapeHtml(v)}</code> <button class="btn btn-sm btn-ghost" type="button" data-copy="${escapeHtml(v)}">Copy</button>`;
  const proofBtn = (path) => path
    ? `<button class="btn btn-sm btn-secondary" type="button" data-proof-report="${escapeHtml(path)}">View screenshot</button>`
    : 'No screenshot';
  const actions = [];
  let title = '';
  let html = '';

  if (kind === 'order') {
    const o = orders.find((x) => x.id === id);
    if (!o) return;
    const addr = o.delivery_address || {};
    title = `Order ${o.order_number}`;
    html = field('Status', `<span class="badge ${statusClass(o.status)}">${statusLabel(o.status)}</span>`)
      + field('Payment', `<span class="badge ${statusClass(o.payment_status)}">${statusLabel(o.payment_status)}</span>`)
      + field('Method', escapeHtml(o.payment_method || 'legacy'))
      + field('Customer', escapeHtml(o.customer_name || 'Customer'))
      + field('Total', formatNaira(o.total_kobo))
      + field('Transfer reference', o.manual_payment_ref ? copyBtn(o.manual_payment_ref) : '—')
      + field('Sender', escapeHtml(o.manual_payment_sender || '—'))
      + field('Submitted', o.manual_payment_submitted_at ? formatDate(o.manual_payment_submitted_at, true) : '—')
      + field('Proof', proofBtn(o.payment_proof_path))
      + field('Delivery address', escapeHtml([addr.street, addr.city, addr.state, addr.landmark].filter(Boolean).join(', ') || '—'))
      + field('Placed', formatDate(o.created_at, true));

    const { data: items } = await supabase.from('order_items')
      .select('title_snapshot, quantity, line_total_kobo, vendor_net_kobo, fulfillment_status, vendors(name)')
      .eq('order_id', id);
    if (items?.length) {
      html += `<h3 style="margin-top:12px">Items</h3>` + items.map((i) => field(
        `${i.title_snapshot} × ${i.quantity} · ${i.vendors?.name || ''}`,
        `${formatNaira(i.line_total_kobo)} <span class="badge ${statusClass(i.fulfillment_status)}">${statusLabel(i.fulfillment_status)}</span>`
      )).join('');
    }
    if (o.payment_status === 'success' && ['manual_transfer', 'vendor_direct'].includes(o.payment_method)) actions.push(['refund-transfer', 'Record refund', 'btn-danger']);
    if (['manual_transfer', 'vendor_direct'].includes(o.payment_method) && o.payment_status !== 'success' && o.manual_payment_submitted_at) {
      actions.push(['confirm-transfer', 'Confirm transfer', 'btn']);
      actions.push(['reject-transfer', 'Reject transfer', 'btn-ghost']);
    }
    actions.push(['open-order', 'Open order page ↗', 'btn-secondary']);
  } else if (kind === 'bundle') {
    const b = bundles.find((x) => x.id === id);
    if (!b) return;
    title = `${String(b.plan).charAt(0).toUpperCase() + String(b.plan).slice(1)} bundle`;
    const warnings =
      (b.payment_code && b.status !== 'pending'
        ? `<div class="alert alert-warn" style="margin-bottom:8px">This code is <strong>${escapeHtml(b.status)}</strong> - do not accept another payment for it.</div>` : '')
      + (b.submitted_amount_kobo && b.submitted_amount_kobo !== b.amount_kobo
        ? `<div class="alert alert-danger" style="margin-bottom:8px">Amount sent (${formatNaira(b.submitted_amount_kobo)}) differs from the bundle price (${formatNaira(b.amount_kobo)}). Check before granting access.</div>` : '');
    html = warnings + field('Account', escapeHtml(b.profiles?.full_name || 'Account'))
      + field('Amount', formatNaira(b.amount_kobo))
      + field('Status', `<span class="badge ${b.status === 'active' ? 'badge-paid' : b.status === 'pending' ? 'badge-pending' : 'badge-cancelled'}">${escapeHtml(b.status)}</span>`)
      + field('Requested', formatDate(b.created_at, true))
      + field('Payment code', b.payment_code ? copyBtn(b.payment_code) : 'Not issued yet')
      + field('Amount sent', b.submitted_amount_kobo ? formatNaira(b.submitted_amount_kobo) : 'Not submitted')
      + field('Reference', b.submitted_reference ? copyBtn(b.submitted_reference) : 'Not submitted')
      + field('Submitted', b.submitted_at ? formatDate(b.submitted_at, true) : '—')
      + field('Proof', proofBtn(b.submitted_proof_path))
      + field('Ends', b.status === 'active' && b.current_period_end ? formatDate(b.current_period_end) : 'Not active')
      + field('Benefits', (Array.isArray(b.benefits) ? b.benefits : []).map((x) => escapeHtml(x)).join('<br>') || '—');
    if (b.status === 'pending') {
      actions.push(['activate-bundle', 'Activate bundle', 'btn']);
      actions.push(['reject-bundle', 'Reject request', 'btn-ghost']);
    }
  } else if (kind === 'customer') {
    const c = customers.find((x) => x.id === id) || {};
    const au = authUsers.find((u) => u.id === id) || {};
    title = c.full_name || au.email || 'Customer';
    const email = au.email || '';
    const custOrders = orders.filter((o) => (o.customer_id && o.customer_id === id) || (o.customer_email && email && o.customer_email.toLowerCase() === email.toLowerCase()));
    const custTickets = tickets.filter((t) => email && (t.email || '').toLowerCase() === email.toLowerCase());
    const custBundles = bundles.filter((b) => b.account_id === id);
    const custFeedback = feedback.filter((f) => f.user_id === id || (email && (f.contact_email || '').toLowerCase() === email.toLowerCase()));
    html = field('Name', escapeHtml(c.full_name || '—'))
      + field('Email', email ? copyBtn(email) : '—')
      + field('Email confirmed', au.email_confirmed_at ? `Yes (${formatDate(au.email_confirmed_at, true)})` : '<span class="badge badge-pending">Not confirmed</span>')
      + field('Phone', escapeHtml(c.phone || '—'))
      + field('Role', escapeHtml(c.role || 'account'))
      + field('Account ID', copyBtn(id))
      + field('Joined', formatDate(c.created_at || au.created_at, true))
      + `<h3 style="margin-top:16px">Orders (${custOrders.length})</h3>`
      + (custOrders.length ? `<div class="table-wrap"><table class="data"><thead><tr><th>Order</th><th>Status</th><th>Payment</th><th class="num">Total</th><th>Date</th></tr></thead><tbody>${custOrders.map((o) => `<tr><td>${escapeHtml(o.order_number || '')}<div class="small muted">${escapeHtml(o.customer_name || '')} · ${escapeHtml(o.customer_phone || '')}</div><div class="small muted">${escapeHtml(typeof o.delivery_address === 'string' ? o.delivery_address : (o.delivery_address ? [o.delivery_address.address, o.delivery_address.city, o.delivery_address.state].filter(Boolean).join(', ') : ''))}</div></td><td>${escapeHtml(o.status || '')}</td><td>${escapeHtml(o.payment_status || '')}</td><td class="num">${formatNaira(o.total_kobo||0)}</td><td>${formatDate(o.created_at)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="small muted">No orders found for this account.</p>')
      + `<h3 style="margin-top:16px">Support messages (${custTickets.length})</h3>`
      + (custTickets.length ? custTickets.map((t) => `<div class="card card-flat small" style="margin-bottom:8px"><strong>${escapeHtml(t.subject||'')}</strong> · ${formatDate(t.created_at)}<br>${escapeHtml(t.message||'')}</div>`).join('') : '<p class="small muted">No support messages.</p>')
      + `<h3 style="margin-top:16px">Bundles (${custBundles.length})</h3>`
      + (custBundles.length ? custBundles.map((b) => `<div class="small" style="margin-bottom:6px"><span class="badge badge-info">${escapeHtml(b.plan)}</span> ${escapeHtml(b.status)} · ${formatNaira(b.amount_kobo||0)} · ${formatDate(b.created_at)}</div>`).join('') : '<p class="small muted">No bundle records.</p>')
      + `<h3 style="margin-top:16px">Feedback (${custFeedback.length})</h3>`
      + (custFeedback.length ? custFeedback.map((f) => `<div class="card card-flat small" style="margin-bottom:8px">${'★'.repeat(Number(f.rating)||0)} · ${escapeHtml(f.kind||'')} · ${escapeHtml(f.area||'')} · ${formatDate(f.created_at)}<br>${escapeHtml(f.body||'')}</div>`).join('') : '<p class="small muted">No feedback.</p>');
  } else if (kind === 'vendor') {
    const v = vendors.find((x) => x.id === id);
    if (!v) return;
    title = v.name;
    html = field('Store link', `<a href="store.html?slug=${encodeURIComponent(v.slug)}" target="_blank" rel="noopener">${escapeHtml(v.slug)} ↗</a>`)
      + field('Status', `<span class="badge ${statusClass(v.status)}">${statusLabel(v.status)}</span>`)
      + field('Plan', `<span class="badge badge-info">${escapeHtml(v.plan)}</span>`)
      + field('Commission override', v.commission_override_bps === null ? 'None (category rate)' : `${(v.commission_override_bps / 100).toFixed(2)}%`)
      + field('Featured until', v.featured_until ? formatDate(v.featured_until) : '—')
      + field('Joined', formatDate(v.created_at));
    actions.push(v.status === 'published' ? ['suspend-vendor', 'Suspend store', 'btn-ghost'] : ['publish-vendor', 'Publish store', 'btn']);
  } else {
    return;
  }

  const reviews = auditLogs.filter((a) => a.action === 'admin.review' && a.entity_id === id);
  body.innerHTML = `
    <h2 id="report-title" style="margin-bottom:8px">${escapeHtml(title)}</h2>
    ${html}
    <h3 style="margin-top:16px">Review</h3>
    ${reviews.length
      ? `<div class="stack" style="margin-bottom:8px">${reviews.map((r) => `<div class="card card-flat small"><span class="muted">${formatDate(r.created_at, true)}</span><br>${escapeHtml(r.after?.note || '')}</div>`).join('')}</div>`
      : '<p class="small muted">No review notes yet.</p>'}
    <div class="field"><label for="review-note">Add a review note</label>
      <textarea id="review-note" maxlength="1000" style="min-height:70px" placeholder="What did you check? Anything suspicious?"></textarea></div>
    <button class="btn btn-sm btn-secondary" type="button" id="review-save">Save review</button>
    <div class="cluster" style="margin-top:16px" id="report-actions">
      ${actions.map(([action, label, cls]) => `<button class="btn ${cls}" type="button" data-report-action="${action}">${label}</button>`).join('')}
    </div>`;

  dialog.showModal();

  $('#review-save').addEventListener('click', async () => {
    const note = $('#review-note').value.trim();
    if (!note) return toast('Write a note first.', 'error');
    try {
      await api('/api/admin?action=save-review', { method: 'POST', body: { entity: kind, entity_id: id, note } });
      toast('Review saved.', 'success');
      await loadAll();
      dialog.close();
    } catch (err) { toast(err.message, 'error'); }
  });
  body.querySelectorAll('[data-proof-report]').forEach((b) => b.addEventListener('click', async () => {
    const { data, error } = await supabase.storage.from('payment-proofs').createSignedUrl(b.dataset.proofReport, 600);
    if (error) return toast(error.message, 'error');
    window.open(data.signedUrl, '_blank', 'noopener');
  }));
  body.querySelectorAll('[data-report-action]').forEach((b) => b.addEventListener('click', () => runReportAction(b.dataset.reportAction, id)));
}

function runReportAction(action, id) {
  if (action === 'open-order') { window.open(`order.html?id=${encodeURIComponent(id)}`, '_blank', 'noopener'); return; }
  if (action === 'confirm-transfer') {
    if (confirm('Confirm the transfer is in the account?')) adminAction('confirm-transfer', { order_id: id }, 'Payment confirmed.');
    return;
  }
  if (action === 'reject-transfer') {
    const reason = prompt('Reason shown to the customer:');
    if (reason?.trim()) adminAction('reject-transfer', { order_id: id, reason: reason.trim() }, 'Transfer rejected.');
    return;
  }
  if (action === 'refund-transfer') {
    if (confirm('Only after sending the refund. Continue?')) adminAction('refund-transfer', { order_id: id }, 'Refund recorded.');
    return;
  }
  if (action === 'activate-bundle') {
    if (confirm('Activate this bundle? Only after the payment is received.')) adminAction('activate-bundle', { subscription_id: id }, 'Bundle activated.');
    return;
  }
  if (action === 'reject-bundle') {
    if (confirm('Reject this bundle request?')) adminAction('reject-bundle', { subscription_id: id }, 'Request rejected.');
    return;
  }
  if (action === 'publish-vendor') { adminAction('publish-vendor', { vendor_id: id }, 'Store published.'); return; }
  if (action === 'suspend-vendor' && confirm('Suspend this store?')) adminAction('suspend-vendor', { vendor_id: id }, 'Store suspended.');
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
        <td><button class="order-link" type="button" data-report="vendor:${v.id}">${escapeHtml(v.name)}</button><div class="small muted">${escapeHtml(v.slug)}</div></td>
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
        <td><button class="order-link" type="button" data-report="order:${o.id}">${escapeHtml(o.order_number)}</button></td>
        <td>${escapeHtml(o.customer_name || 'Customer')}</td>
        <td><span class="badge ${statusClass(o.status)}">${statusLabel(o.status)}</span></td>
        <td><span class="badge ${statusClass(o.payment_status)}">${statusLabel(o.payment_status)}</span>
          ${['manual_transfer', 'vendor_direct'].includes(o.payment_method) ? `<div class="small muted">${o.payment_method === 'vendor_direct' ? 'Direct to vendor · ' : ''}${o.manual_payment_submitted_at ? `Transfer: ${escapeHtml(o.manual_payment_sender || 'submitted')}` : 'Transfer: not submitted'}</div>` : ''}</td>
        <td class="num">${formatNaira(o.total_kobo)}</td>
        <td>${formatDate(o.created_at)}</td>
        <td class="table-actions">
          ${o.payment_proof_path ? `<button class="btn btn-sm btn-secondary" data-proof="${o.id}">Proof</button>` : ''}
          ${o.payment_status === 'success' && ['manual_transfer', 'vendor_direct'].includes(o.payment_method) ? `<button class="btn btn-sm btn-danger" data-refund-transfer="${o.id}">Record refund</button>` : ''}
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


function renderFeedback() {
  const box = $('#feedback-table');
  if (!box) return;
  if (!feedback.length) {
    box.innerHTML = emptyState('No ratings yet.', 'Ratings sent from the Rate JOVAN page will appear here.');
    return;
  }
  box.innerHTML = `<div class="table-wrap"><table class="data">
    <thead><tr><th>Date</th><th>Rating</th><th>Type</th><th>Area</th><th>Message</th><th>Contact</th><th>Status</th><th>Actions</th></tr></thead>
    <tbody>${feedback.map((f) => `<tr>
      <td class="small muted">${formatDate(f.created_at)}</td>
      <td>${'★'.repeat(Number(f.rating)||0)}${'☆'.repeat(Math.max(0,5-(Number(f.rating)||0)))}</td>
      <td>${escapeHtml(f.kind || '')}</td>
      <td>${escapeHtml(f.area || '')}</td>
      <td style="max-width:340px">${escapeHtml(f.body || '') || '<span class="muted">—</span>'}<div class="tiny muted">${escapeHtml(f.page || '')}</div></td>
      <td class="small">${f.contact_email ? `<a href="mailto:${escapeHtml(f.contact_email)}">${escapeHtml(f.contact_email)}</a>` : '<span class="muted">—</span>'}</td>
      <td><span class="badge ${f.status === 'new' ? 'badge-pending' : f.status === 'reviewed' ? 'badge-info' : 'badge-paid'}">${escapeHtml(f.status)}</span></td>
      <td class="table-actions">
        ${f.status !== 'reviewed' ? `<button class="btn btn-sm btn-secondary" data-feedback-status="${f.id}" data-status="reviewed">Mark reviewed</button>` : ''}
        ${f.status !== 'closed' ? `<button class="btn btn-sm btn-ghost" data-feedback-status="${f.id}" data-status="closed">Close</button>` : ''}
      </td>
    </tr>`).join('')}</tbody></table></div>`;

  box.querySelectorAll('[data-feedback-status]').forEach((btn) => btn.addEventListener('click', async () => {
    const id = btn.dataset.feedbackStatus;
    const status = btn.dataset.status;
    btn.disabled = true;
    const { error } = await supabase.from('platform_feedback').update({ status }).eq('id', id);
    if (error) { toast(error.message, 'error'); btn.disabled = false; return; }
    const row = feedback.find((x) => x.id === id);
    if (row) row.status = status;
    renderFeedback();
    toast('Feedback updated.', 'success');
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
    $('#report-dialog')?.close();
    await loadAll();
  } catch (err) {
    toast(err.message, 'error');
  }
}
