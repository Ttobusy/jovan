import { supabase } from '../supabase.js';
import { requireUser } from '../auth.js';
import { $, escapeHtml, formatDate, statusClass, statusLabel, emptyState, toast, setBusy } from '../ui.js';
import { formatNaira } from '../money.js';
import { storeCard } from '../components.js';
import { startTour } from '../tour.js';
import { mountBundleBanner } from '../bundle.js';

const CUSTOMER_TOUR = [
  { selector: '.site-header', title: 'Your account', body: 'One sign-in for shopping and selling. The header keeps your cart and account.' },
  { selector: '[data-tab="orders"]', title: 'Orders', body: 'Every order and its status - pay, upload transfer proof, or follow delivery.', before: () => document.querySelector('[data-tab="orders"]')?.click() },
  { selector: '[data-tab="following"]', title: 'Following', body: 'The stores you follow, with their latest products.', before: () => document.querySelector('[data-tab="following"]')?.click() },
  { selector: '[data-tab="notifications"]', title: 'Notifications', body: 'Payment and order updates - live while this page is open.', before: () => document.querySelector('[data-tab="notifications"]')?.click() },
  { selector: '[data-tab="profile"]', title: 'Profile', body: 'Your details, password change and sign-out.', before: () => document.querySelector('[data-tab="profile"]')?.click() },
  { selector: '#vendor-cta', title: 'Sell too', body: 'Open your own store with the same account whenever you want.' },
  { selector: '#concierge-fab', title: 'JOVAN concierge', body: 'Stuck? This floating helper answers from JOVAN help topics on any page.' }
];

const me = await requireUser();
if (me) {
  mountBundleBanner('#bundle-banner').catch(() => null);
  // Live notifications: refresh the tab when a new one arrives.
  if (supabase) {
    supabase.channel(`notifications-${me.user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${me.user.id}` }, () => {
        const active = document.querySelector('[data-tab][aria-selected="true"]')?.dataset.tab;
        if (active === 'notifications') renderTab('notifications');
      }).subscribe();
  }
  $('#account-hello').textContent = me.profile?.full_name ? `Hello, ${me.profile.full_name.split(' ')[0]}.` : 'My account';
  if (me.profile?.role === 'customer') $('#vendor-cta').hidden = false;
  document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    renderTab(b.dataset.tab);
  }));
  renderTab('orders');
  setTimeout(() => startTour({ id: 'customer-account', uid: me.user.id, steps: CUSTOMER_TOUR }), 900);
}

async function renderTab(tab) {
  const el = $('#account-content');
  el.innerHTML = '<div class="skeleton" style="height:120px"></div>';
  if (tab === 'orders') return orders(el);
  if (tab === 'following') return following(el);
  if (tab === 'notifications') return notifications(el);
  return profile(el);
}

async function orders(el) {
  const { data } = await supabase.from('orders')
    .select('id, order_number, status, payment_status, total_kobo, created_at')
    .order('created_at', { ascending: false }).limit(50);
  el.innerHTML = !data?.length
    ? emptyState('No orders yet.', 'Your orders will appear here after checkout.', '<a class="btn btn-sm" href="marketplace.html">Browse the marketplace</a>')
    : `<div class="table-wrap"><table class="data">
        <thead><tr><th>Order</th><th>Date</th><th>Status</th><th>Payment</th><th class="num">Total</th><th></th></tr></thead>
        <tbody>${data.map((o) => `<tr>
          <td>${escapeHtml(o.order_number)}</td>
          <td>${formatDate(o.created_at)}</td>
          <td><span class="badge ${statusClass(o.status)}">${statusLabel(o.status)}</span></td>
          <td><span class="badge ${statusClass(o.payment_status)}">${statusLabel(o.payment_status)}</span></td>
          <td class="num">${formatNaira(o.total_kobo)}</td>
          <td><a class="btn btn-sm btn-secondary" href="order.html?id=${o.id}">View</a></td>
        </tr>`).join('')}</tbody></table></div>`;
}

async function following(el) {
  const { data: follows } = await supabase.from('store_follows').select('vendor_id');
  const ids = (follows || []).map((f) => f.vendor_id);
  if (!ids.length) return void (el.innerHTML = emptyState('You are not following any store yet.', 'Follow a store to keep up with new products.', '<a class="btn btn-sm" href="marketplace.html">Find stores</a>'));
  const { data: vendors } = await supabase.from('public_vendors').select('*').in('id', ids);
  el.innerHTML = `<div class="store-grid">${(vendors || []).map(storeCard).join('')}</div>`;
}

async function notifications(el) {
  const { data } = await supabase.from('notifications')
    .select('id, kind, title, body, read_at, created_at').order('created_at', { ascending: false }).limit(50);
  if (!data?.length) return void (el.innerHTML = emptyState('No notifications.', 'Order and payment updates will appear here.'));
  el.innerHTML = `
    <div class="between" style="margin-bottom:8px"><span class="small muted">${data.filter((n) => !n.read_at).length} unread</span>
      <button class="btn btn-sm btn-secondary" id="mark-read">Mark all read</button></div>
    ${data.map((n) => `<div class="card" style="margin-bottom:8px;border-color:${n.read_at ? 'var(--line)' : 'var(--terracotta)'}">
      <div class="between"><strong>${escapeHtml(n.title)}</strong><span class="small muted">${formatDate(n.created_at, true)}</span></div>
      ${n.body ? `<p class="small muted" style="margin:4px 0 0">${escapeHtml(n.body)}</p>` : ''}
    </div>`).join('')}`;
  $('#mark-read')?.addEventListener('click', async () => {
    await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null);
    notifications(el);
  });
}

async function profile(el) {
  el.innerHTML = `
    <form class="card" id="profile-form" style="max-width:560px">
      <h2>Your details</h2>
      <div class="field"><label for="acc-email">Email</label><input id="acc-email" value="${escapeHtml(me.user.email || '')}" disabled></div>
      <div class="field"><label for="acc-name">Full name</label><input id="acc-name" value="${escapeHtml(me.profile?.full_name || '')}" autocomplete="name" maxlength="100"></div>
      <div class="field"><label for="acc-phone">Phone</label><input id="acc-phone" value="${escapeHtml(me.profile?.phone || '')}" autocomplete="tel" maxlength="20"></div>
      <button class="btn" type="submit" id="save-profile">Save details</button>
      <div class="hr"></div>
      <a class="btn btn-secondary" href="password-reset.html" id="reset-pw">Change my password</a>
      <button class="btn btn-secondary" type="button" id="replay-tour">Replay the dashboard tour</button>
      <button class="btn btn-ghost" type="button" id="sign-out">Sign out</button>
    </form>`;
  $('#replay-tour')?.addEventListener('click', () => startTour({ id: 'customer-account', uid: me.user.id, steps: CUSTOMER_TOUR, force: true }));

  $('#profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#save-profile');
    setBusy(btn, true, 'Saving…');
    const { error } = await supabase.from('profiles').update({
      full_name: $('#acc-name').value.trim(),
      phone: $('#acc-phone').value.trim() || null
    }).eq('id', me.user.id);
    setBusy(btn, false);
    btn.textContent = 'Save details';
    toast(error ? error.message : 'Saved.', error ? 'error' : 'success');
  });
  // "Change my password" is a plain link to password-reset.html (signed-in change).
  $('#sign-out').addEventListener('click', async () => { await supabase.auth.signOut(); location.href = 'index.html'; });
}
