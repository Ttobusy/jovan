import { supabase } from '../supabase.js';
import { api } from '../api.js';
import { $, escapeHtml, formatDate, statusClass, statusLabel, toast, emptyState } from '../ui.js';
import { formatNaira } from '../money.js';
import { vendorContext, mountStoreSetup } from './vendor-common.js';
import { DEMO_ORDERS, DEMO_EARNINGS } from '../demo-data.js';
import { startTour } from '../tour.js';
import { mountBundleBanner } from '../bundle.js';

const VENDOR_TOUR = [
  { selector: '.sidebar', title: 'Your workspace', body: 'Every tool lives here - Home, Orders, Products, Customers, Payments, Marketing, Analytics and Online store. Settings is pinned at the bottom.' },
  { selector: '[data-search-open]', title: 'Find anything', body: 'Press Ctrl+K (or click here) to search orders, products and customers.' },
  { selector: 'summary[aria-label="Notifications"]', title: 'Notifications', body: 'New orders and confirmed payments land here. The badge counts the unread ones.' },
  { selector: 'summary[aria-label="Store menu"]', title: 'Your store', body: 'Visit your storefront, copy your link, or jump to your account and settings.' },
  { selector: '#stat-grid', title: 'The numbers', body: 'Products, active listings, unsettled earnings and lifetime sales at a glance.' },
  { selector: '#next-steps', title: 'Setup checklist', body: 'Work through it to get your store ready - the meter tracks your progress.' },
  { selector: '.sidebar a[href="vendor-orders.html"]', title: 'Orders', body: 'Paid orders, transfers waiting for confirmation and fulfilment all live here.' },
  { selector: '.sidebar a[href="vendor-products.html"]', title: 'Products', body: 'Add items, images, prices and stock. Reviews sit under it.' },
  { selector: '.sidebar a[href="vendor-payouts.html"]', title: 'Payments', body: 'Your payout account, direct customer payments and the commission you owe JOVAN.' },
  { selector: 'a[href="vendor-settings.html"]', title: 'Settings', body: 'Profile, appearance, and closing your store or account.' }
];

function startVendorTour(me, force = false) {
  return startTour({ id: 'vendor-dashboard', uid: me.user.id, steps: VENDOR_TOUR, force });
}

const ctx = await vendorContext();
if (ctx) {
  mountBundleBanner('#bundle-banner').catch(() => null);
  if (!ctx.vendor) {
    $('#page-title').textContent = 'Open your store';
    await mountStoreSetup($('#store-setup'), ctx.me);
    // Account deletion must be reachable even before a store exists.
    const danger = document.querySelector('#danger-zone-section');
    if (danger) { danger.hidden = false; document.querySelector('.app-main').appendChild(danger); }
    bindDangerZone(null);
    setTimeout(() => startVendorTour(ctx.me), 700);
  } else if (ctx.demo) {
    renderDemo(ctx);
  } else {
    await renderDashboard(ctx);
  }
}

function renderDemo({ vendor }) {
  $('#page-title').textContent = vendor.name;
  const danger = document.querySelector('#danger-zone-section');
  if (danger) danger.hidden = true;
  $('#head-actions').innerHTML = `
    <a class="btn btn-secondary btn-sm" href="store.html?slug=${encodeURIComponent(vendor.slug)}&demo=1" target="_blank" rel="noopener">View demo store ↗</a>
    <span class="badge badge-info">Demo data · nothing is saved</span>`;
  $('#vendor-overview').hidden = false;
  $('#stat-grid').innerHTML = `
    <div class="stat"><span>Products</span><strong>4</strong></div>
    <div class="stat"><span>Active listings</span><strong>3</strong></div>
    <div class="stat"><span>Unsettled</span><strong>₦103,960</strong></div>
    <div class="stat"><span>Lifetime sales</span><strong>₦412,300</strong></div>`;
  $('#store-status-card').innerHTML = `
    <span class="eyebrow">Store status</span>
    <h3 style="font-family:var(--font-display);font-size:1.3rem">${vendor.name}</h3>
    <p><span class="badge badge-published">Published</span> <span class="badge badge-info">Free plan</span></p>
    <p class="muted small">${vendor.tagline}</p>
    <p class="small">Link: <code>store.html?slug=${vendor.slug}&amp;demo=1</code></p>
    <a class="btn btn-secondary btn-sm" href="store.html?slug=${vendor.slug}&demo=1">Open storefront</a>`;
  $('#next-steps').innerHTML = `
    <span class="eyebrow">Next steps</span>
    <ul style="list-style:none;padding:0;margin:8px 0 0">
      <li style="display:flex;gap:10px;padding:8px 0;border-bottom:1px solid var(--line)"><span style="color:var(--forest)">✓</span><span class="muted" style="text-decoration:line-through">Add a tagline and store story</span></li>
      <li style="display:flex;gap:10px;padding:8px 0;border-bottom:1px solid var(--line)"><span style="color:var(--forest)">✓</span><span class="muted" style="text-decoration:line-through">Add your first product</span></li>
      <li style="display:flex;gap:10px;padding:8px 0;border-bottom:1px solid var(--line)"><span style="color:var(--forest)">✓</span><span class="muted" style="text-decoration:line-through">Set your payout account</span></li>
      <li style="display:flex;gap:10px;padding:8px 0"><span style="color:var(--ink-muted)">○</span><a href="ai-studio.html?demo=1">Try AI Studio for a fresh storefront</a></li>
    </ul>`;
  $('#recent-orders').innerHTML = `<div class="table-wrap"><table class="data">
      <thead><tr><th>Order</th><th>Item</th><th>Customer</th><th>Status</th><th class="num">Your share</th><th>Date</th></tr></thead>
      <tbody>${DEMO_ORDERS.map((i) => `<tr>
        <td>${i.orders.order_number}</td><td>${i.title_snapshot} × ${i.quantity}</td><td>${i.orders.customer_name}</td>
        <td><span class="badge ${statusClass(i.fulfillment_status)}">${statusLabel(i.fulfillment_status)}</span></td>
        <td class="num">${formatNaira(i.vendor_net_kobo)}</td><td>${formatDate(i.created_at)}</td></tr>`).join('')}</tbody>
    </table></div>
    <p class="small muted" style="margin-top:12px">Unsettled balance: ${formatNaira(DEMO_EARNINGS.unsettled_kobo)} · <a href="vendor-orders.html?demo=1">See orders</a></p>`;
}

async function renderDashboard({ me, vendor }) {
  $('#page-title').textContent = vendor.name;
  $('#head-actions').innerHTML = `
    ${vendor.status === 'published'
      ? `<a class="btn btn-secondary btn-sm" href="store.html?slug=${encodeURIComponent(vendor.slug)}" target="_blank" rel="noopener">View store ↗</a>`
      : `<button class="btn btn-sm" id="publish-store" type="button">Publish store</button>`}
    <a class="btn btn-secondary btn-sm" href="vendor-products.html">Add product</a>
    <a class="btn btn-secondary btn-sm" href="vendor-marketing.html">Promo codes</a>`;

  $('#publish-store')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const { error } = await supabase.from('vendors').update({ status: 'published' }).eq('id', vendor.id);
    if (error) { btn.disabled = false; toast(error.message, 'error'); return; }
    toast('Your store is live.', 'success');
    setTimeout(() => location.reload(), 600);
  });

  const [{ count: allProducts }, { count: activeProducts }, { data: items, error: itemErr }, { data: earnings }, { data: charges }] = await Promise.all([
    supabase.from('products').select('id', { count: 'exact', head: true }).eq('vendor_id', vendor.id),
    supabase.from('products').select('id', { count: 'exact', head: true }).eq('vendor_id', vendor.id).eq('status', 'active'),
    supabase.from('order_items')
      .select('id, title_snapshot, quantity, line_total_kobo, vendor_net_kobo, fulfillment_status, created_at, orders(order_number, customer_name, payment_status)')
      .eq('vendor_id', vendor.id).order('created_at', { ascending: false }).limit(6),
    supabase.from('vendor_earnings').select('*').eq('vendor_id', vendor.id).maybeSingle(),
    supabase.from('commission_charges').select('amount_kobo, submitted_at, status').eq('vendor_id', vendor.id).eq('status', 'due')
  ]);
  if (itemErr) console.warn(itemErr);

  $('#vendor-overview').hidden = false;
  const dueTotal = (charges || []).reduce((n, c) => n + Number(c.amount_kobo), 0);
  const unsubmitted = (charges || []).filter((c) => !c.submitted_at).length;
  const gross = Number(earnings?.gross_kobo || 0);
  const commission = Number(earnings?.commission_kobo || 0);
  const net = Number(earnings?.lifetime_kobo || 0);

  $('#stat-grid').innerHTML = `
    <div class="stat"><span>Products</span><strong>${allProducts ?? 0}</strong></div>
    <div class="stat"><span>Active listings</span><strong>${activeProducts ?? 0}</strong></div>
    <div class="stat"><span>Unsettled</span><strong>${formatNaira(earnings?.unsettled_kobo || 0)}</strong></div>
    <div class="stat"><span>Net earnings</span><strong>${formatNaira(net)}</strong></div>
    ${dueTotal ? `<div class="stat" style="border-color:var(--terracotta)"><span>Commission due</span><strong>${formatNaira(dueTotal)}</strong></div>` : ''}
    <div class="stat" style="grid-column:1/-1"><span>How your money breaks down</span>
      <strong style="font-size:15px">${formatNaira(gross)} made − ${formatNaira(commission)} commission = ${formatNaira(net)}</strong>
      <div class="small muted">Commission is ${gross ? ((commission / gross) * 100).toFixed(1) : '0'}% of your sales.</div>
    </div>`;

  if (dueTotal > 0) {
    if (unsubmitted > 0) {
      $('#commission-lock-amount').textContent = formatNaira(dueTotal);
      const lock = $('#commission-lock');
      lock.showModal();
      lock.addEventListener('cancel', (e) => e.preventDefault());
    } else {
      $('#bundle-banner')?.insertAdjacentHTML('afterend',
        '<div class="alert alert-warn" style="margin-bottom:16px">Commission payment submitted - awaiting JOVAN confirmation.</div>');
    }
  }

  $('#store-status-card').innerHTML = `
    <span class="eyebrow">Store status</span>
    <h3 style="font-family:var(--font-display);font-size:1.3rem">${escapeHtml(vendor.name)}</h3>
    <p><span class="badge ${statusClass(vendor.status)}">${statusLabel(vendor.status)}</span>
      <span class="badge badge-info">${escapeHtml(vendor.plan)} plan</span></p>
    <p class="muted small">${escapeHtml(vendor.tagline || 'Add a tagline so customers know what you sell.')}</p>
    <p class="small">Link: <code>store.html?slug=${escapeHtml(vendor.slug)}</code></p>
    <a class="btn btn-secondary btn-sm" href="vendor-storefront.html">Edit storefront</a>`;

  const steps = [
    [Boolean(vendor.tagline), 'Add a tagline and store story', 'vendor-storefront.html'],
    [Boolean(vendor.logo_url), 'Upload a logo', 'vendor-storefront.html'],
    [(allProducts ?? 0) > 0, 'Add your first product', 'vendor-products.html'],
    [Boolean(vendor.paystack_subaccount_code), 'Set your payout account', 'vendor-payouts.html'],
    [vendor.status === 'published', 'Publish your store', 'vendor-storefront.html'],
    [false, 'Try AI Studio for a fresh storefront', 'ai-studio.html']
  ];
  const doneCount = steps.filter(([done]) => done).length;
  $('#next-steps').innerHTML = `
    <span class="eyebrow">Next steps</span>
    <div class="between" style="margin-top:6px"><span class="small muted">${doneCount} of ${steps.length} complete</span><span class="small">${Math.round((doneCount / steps.length) * 100)}%</span></div>
    <div style="height:8px;background:var(--surface-2);border-radius:999px;overflow:hidden;margin:6px 0 10px" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round((doneCount / steps.length) * 100)}">
      <div style="height:100%;width:${(doneCount / steps.length) * 100}%;background:var(--terracotta)"></div>
    </div>
    <ul style="list-style:none;padding:0;margin:8px 0 0">
      ${steps.map(([done, label, href]) => `
        <li style="display:flex;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)">
          <span aria-hidden="true" style="width:20px;text-align:center;color:${done ? 'var(--forest)' : 'var(--ink-muted)'}">${done ? '✓' : '○'}</span>
          ${done ? `<span class="muted" style="text-decoration:line-through">${escapeHtml(label)}</span>` : `<a href="${href}">${escapeHtml(label)}</a>`}
        </li>`).join('')}
    </ul>
    <button class="btn btn-sm btn-secondary" type="button" data-tour-start style="margin-top:10px">Take the tour</button>`;

  $('#recent-orders').innerHTML = !items?.length
    ? emptyState('No orders yet.', 'When a customer buys from you, it appears here.', '<a class="btn btn-sm" href="vendor-products.html">Add a product</a>')
    : `<div class="table-wrap"><table class="data">
        <thead><tr><th>Order</th><th>Item</th><th>Customer</th><th>Status</th><th class="num">Your share</th><th>Date</th></tr></thead>
        <tbody>${items.map((i) => `
          <tr>
            <td>${escapeHtml(i.orders?.order_number || '—')}</td>
            <td>${escapeHtml(i.title_snapshot)} × ${i.quantity}</td>
            <td>${escapeHtml(i.orders?.customer_name || 'Customer')}</td>
            <td><span class="badge ${statusClass(i.fulfillment_status)}">${statusLabel(i.fulfillment_status)}</span></td>
            <td class="num">${formatNaira(i.vendor_net_kobo)}</td>
            <td>${formatDate(i.created_at)}</td>
          </tr>`).join('')}</tbody>
      </table></div>
      <p class="small" style="margin-top:12px"><a href="vendor-orders.html">See all orders →</a></p>`;

  bindDangerZone(vendor);
  document.querySelector('[data-tour-start]')?.addEventListener('click', () => startVendorTour(ctx.me, true));
  setTimeout(() => startVendorTour(ctx.me), 700);
}

function bindDangerZone(vendor) {
  const closeCard = $('#close-store')?.closest('.card');
  if (!vendor && closeCard) closeCard.hidden = true;
  $('#close-store')?.addEventListener('click', async () => {
    if (!confirm('Delete your store? This cannot be undone.')) return;
    try {
      await api('/api/vendor?action=delete-store', { method: 'POST', body: { confirm: 'DELETE MY STORE' } });
      toast('Store deleted.', 'success');
      setTimeout(() => { location.href = 'account.html'; }, 800);
    } catch (err) { toast(err.message, 'error'); }
  });

  $('#delete-account')?.addEventListener('click', () => $('#account-dialog').showModal());
  $('#acct-cancel')?.addEventListener('click', () => $('#account-dialog').close());
  $('#account-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = $('#acct-error');
    errBox.hidden = true;
    if ($('#acct-confirm').value.trim() !== 'DELETE MY ACCOUNT') {
      errBox.hidden = false;
      errBox.textContent = 'Type DELETE MY ACCOUNT exactly.';
      return;
    }
    const btn = $('#acct-submit');
    btn.disabled = true;
    btn.textContent = 'Deleting…';
    try {
      await api('/api/account?action=delete-account', {
        method: 'POST',
        body: { confirm: 'DELETE MY ACCOUNT', password: $('#acct-password').value }
      });
      await supabase.auth.signOut();
      location.href = 'index.html?account_deleted=1';
    } catch (err) {
      errBox.hidden = false;
      errBox.textContent = err.message;
      btn.disabled = false;
      btn.textContent = 'Delete my account';
    }
  });
}
