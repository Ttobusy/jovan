// Shared dashboard shell for the vendor and admin workspaces.
// One top bar, one grouped sidebar, phone tabs - the Shopify-style structure
// drawn in JOVAN's own style. Customer dashboard reuses it in a later stage.
import { supabase } from './supabase.js';
import { currentUser } from './auth.js';
import { escapeHtml, debounce, toast } from './ui.js';

const ICONS = {
  search: '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="9" r="5.5"/><path d="M13.5 13.5L17 17"/></svg>',
  bell: '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 8a5 5 0 0 1 10 0c0 4 1.5 5 1.5 5h-13S5 12 5 8"/><path d="M8.5 16a1.5 1.5 0 0 0 3 0"/></svg>',
  store: '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M3 7l1.5-4h11L17 7"/><path d="M3 7h14v1.5a2.5 2.5 0 0 1-4.7 1.2A2.5 2.5 0 0 1 10 9.7a2.5 2.5 0 0 1-2.3 1A2.5 2.5 0 0 1 3 8.5z"/><path d="M4 10v7h12v-7"/><path d="M8 17v-4h4v4"/></svg>',
  user: '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="7" r="3.2"/><path d="M4 17c.8-3.2 3.2-5 6-5s5.2 1.8 6 5"/></svg>',
  logout: '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3h4v14h-4"/><path d="M3 10h9"/><path d="M9 7l3 3-3 3"/></svg>'
};

const VENDOR_NAV = [
  { label: 'Home', href: 'vendor-dashboard.html' },
  { label: 'Orders', href: 'vendor-orders.html', badge: 'orders' },
  { label: 'Products', href: 'vendor-products.html', children: [['All products', 'vendor-products.html'], ['Reviews', 'vendor-reviews.html']] },
  { label: 'Customers', href: 'vendor-customers.html' },
  { label: 'Payments', href: 'vendor-payouts.html' },
  { label: 'Marketing', href: 'vendor-marketing.html', children: [['Promo codes', 'vendor-marketing.html'], ['Audience', 'vendor-customers.html']] },
  { label: 'Analytics', href: 'vendor-analytics.html' },
  { label: 'Online store', href: 'vendor-storefront.html' },
  { label: 'Settings', href: 'vendor-settings.html' }
];

const ADMIN_NAV = [
  { label: 'Overview', href: 'admin.html' },
  { label: 'Vendors', href: 'admin.html#vendors' },
  { label: 'Orders', href: 'admin.html#orders', badge: 'adminOrders' },
  { label: 'Customers', href: 'admin.html#customers' },
  { label: 'Payouts', href: 'admin.html#payouts' },
  { label: 'Reviews', href: 'admin.html#reviews' },
  { label: 'Support', href: 'admin.html#support' },
  { label: 'Discounts', href: 'admin.html#discounts' },
  { label: 'AI drafts', href: 'admin.html#ai' },
  { label: 'Audit log', href: 'admin.html#audit' },
  { label: 'Settings', href: 'admin.html#settings' }
];

const file = () => location.pathname.split('/').pop() || 'index.html';

function isActive(href) {
  const [target, hash] = href.split('#');
  if (target !== file()) return false;
  if (!hash) return !location.hash || href === 'vendor-dashboard.html' || href === 'admin.html';
  return location.hash === '#' + hash;
}

function navItem(item, badges) {
  if (item.children) {
    const open = item.children.some(([, href]) => isActive(href)) || isActive(item.href);
    return `<details class="nav-group"${open ? ' open' : ''}>
      <summary>${escapeHtml(item.label)}</summary>
      ${item.children.map(([label, href]) => `<a href="${href}"${isActive(href) ? ' aria-current="page"' : ''}>${escapeHtml(label)}</a>`).join('')}
    </details>`;
  }
  const badge = item.badge && badges[item.badge] ? `<span class="nav-badge">${badges[item.badge]}</span>` : '';
  return `<a href="${item.href}"${isActive(item.href) ? ' aria-current="page"' : ''}>${escapeHtml(item.label)}${badge}</a>`;
}

export async function initDashboardShell() {
  if (document.body.dataset.shell !== 'workspace') return;
  const isAdmin = document.body.dataset.role === 'admin';
  const header = document.getElementById('app-header');
  const shell = document.querySelector('.app-shell');
  if (!header || !shell) return;

  const me = await currentUser().catch(() => null);
  const badges = {};

  let vendor = null;
  if (me && supabase) {
    if (!isAdmin) {
      const { data } = await supabase.from('vendors').select('id, name, slug, status').eq('owner_id', me.user.id).maybeSingle();
      vendor = data;
    }
    if (vendor) {
      const { count } = await supabase.from('order_items').select('id', { count: 'exact', head: true })
        .eq('vendor_id', vendor.id).in('fulfillment_status', ['paid', 'processing']);
      if (count) badges.orders = count;
    }
    if (isAdmin) {
      const { count } = await supabase.from('orders').select('id', { count: 'exact', head: true })
        .eq('payment_status', 'pending').not('manual_payment_submitted_at', 'is', null);
      if (count) badges.adminOrders = count;
    }
  }

  const storeHref = vendor ? `store.html?slug=${encodeURIComponent(vendor.slug)}` : 'vendor-dashboard.html';
  header.innerHTML = `
    <header class="site-header dash-topbar">
      <div class="container">
        <a class="brand" href="${isAdmin ? 'admin.html' : 'vendor-dashboard.html'}"><img class="brand-mark" src="assets/logo-mark.svg" alt="" width="26" height="26">JOVAN<span class="dot">.</span></a>
        <button class="dash-search" type="button" data-search-open>
          ${ICONS.search}<span>Search orders, products, customers</span><kbd>Ctrl K</kbd>
        </button>
        <div class="header-actions">
          <details class="dash-menu-wrap">
            <summary class="icon-btn" aria-label="Notifications">${ICONS.bell}<span class="cart-count" data-notif-count hidden></span></summary>
            <div class="dash-menu" data-notif-menu><div class="skeleton" style="height:44px"></div></div>
          </details>
          <details class="dash-menu-wrap">
            <summary class="icon-btn" aria-label="Store menu">${ICONS.store}</summary>
            <div class="dash-menu">
              <div class="menu-head"><strong>${escapeHtml(vendor?.name || (isAdmin ? 'JOVAN platform' : 'No store yet'))}</strong>
                <div class="tiny muted">${vendor ? escapeHtml(vendor.status) : isAdmin ? 'Admin console' : 'Open a store to start'}</div></div>
              ${vendor ? `<a href="${storeHref}" target="_blank" rel="noopener">Visit store ↗</a>
                <a href="vendor-storefront.html">Store settings</a>
                <button class="menu-item" type="button" data-copy-store="${escapeHtml(vendor.slug)}">Copy store link</button>` : `<a href="vendor-dashboard.html">Open a store</a>`}
              <div class="tiny muted" style="padding:8px 10px 0">More stores need the multi-store upgrade.</div>
            </div>
          </details>
          <details class="dash-menu-wrap">
            <summary class="icon-btn" aria-label="Account menu">${ICONS.user}</summary>
            <div class="dash-menu">
              <div class="menu-head"><strong>${escapeHtml(me?.profile?.full_name || 'Account')}</strong><div class="tiny muted">${escapeHtml(me?.user?.email || '')}</div></div>
              <a href="account.html">My account</a>
              <a href="settings.html">Settings &amp; appearance</a>
              ${isAdmin ? '<a href="vendor-dashboard.html">Vendor workspace</a>' : me?.profile?.role === 'admin' ? '<a href="admin.html">Admin console</a>' : ''}
              <a href="support.html">Support</a>
              <button class="menu-item" type="button" data-signout>Sign out</button>
            </div>
          </details>
        </div>
      </div>
    </header>`;

  const nav = isAdmin ? ADMIN_NAV : VENDOR_NAV;
  shell.insertAdjacentHTML('afterbegin', `
    <aside class="sidebar">
      <nav aria-label="Workspace sections">
        ${nav.map((item) => navItem(item, badges)).join('')}
      </nav>
    </aside>`);

  const tabs = isAdmin
    ? [['admin.html', 'Overview'], ['admin.html#vendors', 'Vendors'], ['admin.html#orders', 'Orders'], ['admin.html#settings', 'More']]
    : [['vendor-dashboard.html', 'Home'], ['vendor-orders.html', 'Orders'], ['vendor-products.html', 'Products'], ['vendor-settings.html', 'More']];
  document.body.insertAdjacentHTML('beforeend', `
    <nav class="mobile-tabbar" aria-label="Quick navigation">
      ${tabs.map(([href, label]) => `<a href="${href}"${isActive(href) ? ' aria-current="page"' : ''}>${label}</a>`).join('')}
    </nav>`);

  // ── Search ────────────────────────────────────────────────────────────
  const dialog = document.createElement('dialog');
  dialog.id = 'dash-search';
  dialog.className = 'modal dash-search-dialog';
  dialog.setAttribute('aria-label', 'Search');
  dialog.innerHTML = `
    <div class="between" style="gap:12px">
      <input id="dash-search-input" placeholder="Search orders, products, customers…" aria-label="Search orders, products and customers" autocomplete="off">
      <button class="icon-btn" type="button" data-search-close aria-label="Close search">×</button>
    </div>
    <div id="dash-search-results" class="stack" style="margin-top:12px;max-height:50vh;overflow:auto"></div>`;
  document.body.appendChild(dialog);
  const searchInput = dialog.querySelector('#dash-search-input');
  const searchResults = dialog.querySelector('#dash-search-results');
  document.querySelectorAll('[data-search-open]').forEach((b) => b.addEventListener('click', () => { dialog.showModal(); searchInput.focus(); }));
  dialog.querySelector('[data-search-close]').addEventListener('click', () => dialog.close());
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); dialog.showModal(); searchInput.focus(); }
  });

  const group = (title, rows) => rows?.length
    ? `<div class="search-group"><h4>${escapeHtml(title)}</h4>${rows.join('')}</div>` : '';

  searchInput.addEventListener('input', debounce(async () => {
    const q = searchInput.value.trim().replace(/[%_]/g, '');
    if (q.length < 2 || !supabase) { searchResults.innerHTML = '<p class="small muted">Type at least two letters.</p>'; return; }
    searchResults.innerHTML = '<div class="skeleton" style="height:80px"></div>';

    const productQuery = vendor
      ? supabase.from('products').select('id, title, status').eq('vendor_id', vendor.id).ilike('title', `%${q}%`).limit(5)
      : Promise.resolve({ data: [] });
    const [products, orders, customers] = await Promise.all([
      productQuery,
      supabase.from('orders').select('id, order_number, customer_name, status').ilike('order_number', `%${q}%`).limit(5),
      supabase.from('orders').select('customer_name, customer_email').or(`customer_name.ilike.%${q}%,customer_email.ilike.%${q}%`).limit(5)
    ]);

    const customerRows = [...new Map((customers.data || []).map((c) => [c.customer_email, c])).values()];
    searchResults.innerHTML =
      group('Products', (products.data || []).map((p) => `<a class="search-result" href="vendor-products.html">${escapeHtml(p.title)} <span class="tiny muted">${escapeHtml(p.status)}</span></a>`)) +
      group('Orders', (orders.data || []).map((o) => `<a class="search-result" href="${isAdmin ? 'admin.html#orders' : 'vendor-orders.html'}">${escapeHtml(o.order_number)} <span class="tiny muted">${escapeHtml(o.customer_name || '')} · ${escapeHtml(o.status)}</span></a>`)) +
      group('Customers', customerRows.map((c) => `<a class="search-result" href="${isAdmin ? 'admin.html#customers' : 'vendor-customers.html'}">${escapeHtml(c.customer_name || 'Customer')} <span class="tiny muted">${escapeHtml(c.customer_email || '')}</span></a>`)) +
      (!(products.data || []).length && !(orders.data || []).length && !customerRows.length ? '<p class="small muted">Nothing matched.</p>' : '');
  }, 280));

  // ── Notifications ─────────────────────────────────────────────────────
  const notifMenu = header.querySelector('[data-notif-menu]');
  const notifBadge = header.querySelector('[data-notif-count]');
  if (me && supabase) {
    const { data: notes } = await supabase.from('notifications')
      .select('id, title, body, read_at, created_at').eq('user_id', me.user.id)
      .order('created_at', { ascending: false }).limit(8);
    const unread = (notes || []).filter((n) => !n.read_at).length;
    if (unread) { notifBadge.textContent = unread > 9 ? '9+' : String(unread); notifBadge.hidden = false; }
    notifMenu.innerHTML = `<div class="menu-head"><strong>Notifications</strong><div class="tiny muted">${unread} unread</div></div>` +
      ((notes || []).length
        ? notes.map((n) => `<a href="account.html"><strong style="font-weight:${n.read_at ? '500' : '700'}">${escapeHtml(n.title)}</strong><span class="tiny muted" style="display:block">${escapeHtml((n.body || '').slice(0, 80))}</span></a>`).join('')
        : '<p class="small muted" style="padding:8px 10px">Nothing yet.</p>') +
      (unread ? '<button class="menu-item" type="button" data-read-all>Mark all as read</button>' : '');
    notifMenu.querySelector('[data-read-all]')?.addEventListener('click', async () => {
      await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', me.user.id).is('read_at', null);
      notifBadge.hidden = true;
      toast('Notifications marked read.', 'success');
    });
  } else {
    notifMenu.innerHTML = '<p class="small muted" style="padding:8px 10px">Sign in to see notifications.</p>';
  }

  header.querySelector('[data-copy-store]')?.addEventListener('click', async (e) => {
    const url = `${location.origin}/store.html?slug=${encodeURIComponent(e.currentTarget.dataset.copyStore)}`;
    try { await navigator.clipboard.writeText(url); toast('Store link copied.', 'success'); }
    catch { toast(url); }
  });
}
