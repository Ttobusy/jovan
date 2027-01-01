// Shared dashboard shell: 56px dark top bar, fixed 240px sidebar, content
// panel with its own scroll. Shopify-style structure, drawn in JOVAN's style.
import { supabase } from './supabase.js';
import { mark, wordmark } from './logo.js';
import { currentUser } from './auth.js';
import { bizledgerLink, storeLink } from './links.js';
import { escapeHtml, debounce, toast } from './ui.js';
import { demoOn } from './demo.js';

const icon = (paths) => `<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const ICONS = {
  home: icon('<path d="M3 9.5 10 4l7 5.5"/><path d="M5 8.5V16h10V8.5"/>'),
  orders: icon('<path d="M5 3h10v14l-2-1.5L11 17l-2-1.5L7 17l-2-1.5z"/><path d="M8 7h4M8 10h4"/>'),
  products: icon('<path d="M3.5 6.5 10 3l6.5 3.5v7L10 17l-6.5-3.5z"/><path d="M3.5 6.5 10 10l6.5-3.5M10 10v7"/>'),
  customers: icon('<circle cx="8" cy="7" r="2.6"/><path d="M3 16c.6-2.8 2.6-4.4 5-4.4s4.4 1.6 5 4.4"/><path d="M13 5.2a2.4 2.4 0 0 1 0 4.6M14.5 16c-.2-1.4-.6-2.6-1.4-3.5 2 .2 3.5 1.6 3.9 3.5"/>'),
  payments: icon('<rect x="3" y="5" width="14" height="10" rx="2"/><path d="M3 8.5h14M6 12.5h3"/>'),
  marketing: icon('<path d="M4 8.5v3l9 4V4.5z"/><path d="M13 7a3 3 0 0 1 0 6M6.5 11.7V16"/>'),
  analytics: icon('<path d="M3 16h14"/><path d="M5.5 13V9M10 13V5.5M14.5 13v-5"/>'),
  store: icon('<path d="M3.5 7 5 3.5h10L16.5 7"/><path d="M3.5 7h13v1.2a2.2 2.2 0 0 1-4 1.3 2.2 2.2 0 0 1-3.5 0 2.2 2.2 0 0 1-3.5 0 2.2 2.2 0 0 1-2-2.5z"/><path d="M5 9.5V16h10V9.5"/><path d="M8.5 16v-3.5h3V16"/>'),
  settings: icon('<circle cx="10" cy="10" r="2.6"/><path d="M10 3v2M10 15v2M3 10h2M15 10h2M5 5l1.4 1.4M13.6 13.6 15 15M15 5l-1.4 1.4M6.4 13.6 5 15"/>'),
  reviews: icon('<path d="m10 3 2 4.2 4.6.6-3.4 3.2.9 4.6L10 13.4 5.9 15.6l.9-4.6L3.4 7.8 8 7.2z"/>'),
  discounts: icon('<path d="M3 10.5V4h6.5l7 7-6 6z"/><circle cx="6.5" cy="6.5" r="1"/>'),
  support: icon('<path d="M4 4h12v8H9l-4 3v-3H4z"/><path d="M7 7.5h6M7 9.5h4"/>'),
  ledger: icon('<path d="M4.5 3h9a2 2 0 0 1 2 2v12h-9a2 2 0 0 1-2-2z"/><path d="M4.5 15a2 2 0 0 1 2-2h9"/><path d="M8 6.5h4.5M8 9.5h4.5"/>'),
  search: icon('<circle cx="9" cy="9" r="5.5"/><path d="M13.5 13.5 17 17"/>'),
  bell: icon('<path d="M5 8a5 5 0 0 1 10 0c0 4 1.5 5 1.5 5h-13S5 12 5 8"/><path d="M8.5 16a1.5 1.5 0 0 0 3 0"/>'),
  menu: icon('<path d="M3 6h14M3 10h14M3 14h14"/>'),
  logout: icon('<path d="M12 3h4v14h-4"/><path d="M3 10h9"/><path d="M9 7l3 3-3 3"/>')
};

const VENDOR_NAV = [
  { label: 'Home', href: 'vendor-dashboard.html', icon: 'home' },
  { label: 'Orders', href: 'vendor-orders.html', icon: 'orders', badge: 'orders' },
  { label: 'Products', href: 'vendor-products.html', icon: 'products', children: [['All products', 'vendor-products.html'], ['Reviews', 'vendor-reviews.html']] },
  { label: 'Customers', href: 'vendor-customers.html', icon: 'customers' },
  { label: 'Payments', href: 'vendor-payouts.html', icon: 'payments' },
  { label: 'Marketing', href: 'vendor-marketing.html', icon: 'marketing', children: [['Promo codes', 'vendor-marketing.html'], ['Audience', 'vendor-customers.html']] },
  { label: 'Discounts', href: 'vendor-marketing.html', icon: 'discounts' },
  { label: 'Analytics', href: 'vendor-analytics.html', icon: 'analytics' },
  { label: 'Online store', href: 'vendor-storefront.html', icon: 'store' },
  { label: 'BizLedger', href: bizledgerLink(), icon: 'ledger', external: true }
];

const ADMIN_NAV = [
  { label: 'Overview', href: 'admin.html', icon: 'home' },
  { group: 'Selling' },
  { label: 'Vendors', href: 'admin.html#vendors', icon: 'store' },
  { label: 'Orders', href: 'admin.html#orders', icon: 'orders', badge: 'adminOrders' },
  { label: 'Customers', href: 'admin.html#customers', icon: 'customers' },
  { group: 'Money' },
  { label: 'Finance', href: 'admin.html#finance', icon: 'analytics' },
  { label: 'Payouts', href: 'admin.html#payouts', icon: 'payments' },
  { label: 'Bundles', href: 'admin.html#bundles', icon: 'discounts' },
  { label: 'Discounts', href: 'admin.html#discounts', icon: 'discounts' },
  { group: 'People' },
  { label: 'Support', href: 'admin.html#support', icon: 'support' },
  { label: 'Reviews', href: 'admin.html#reviews', icon: 'reviews' },
  { label: 'Ratings', href: 'admin.html#feedback', icon: 'reviews' },
  { group: 'System' },
  { label: 'AI drafts', href: 'admin.html#ai', icon: 'marketing' },
  { label: 'Audit log', href: 'admin.html#audit', icon: 'orders' }
];

const file = () => location.pathname.split('/').pop() || 'index.html';

function isActive(href) {
  const [target, hash] = href.split('#');
  if (target !== file()) return false;
  if (!hash) return !location.hash;
  return location.hash === '#' + hash;
}

function navItem(item, badges) {
  if (item.group) return `<p class="nav-label">${escapeHtml(item.group)}</p>`;
  if (item.children) {
    const open = item.children.some(([, href]) => isActive(href));
    return `<details class="nav-group"${open ? ' open' : ''}>
      <summary>${ICONS[item.icon] || ''}<span>${escapeHtml(item.label)}</span></summary>
      ${item.children.map(([label, href]) => `<a href="${href}"${isActive(href) ? ' aria-current="page"' : ''}>${escapeHtml(label)}</a>`).join('')}
    </details>`;
  }
  const badge = item.badge && badges[item.badge] ? `<span class="nav-badge">${badges[item.badge]}</span>` : '';
  const external = item.external ? ' target="_blank" rel="noopener"' : '';
  const current = !item.external && isActive(item.href) ? ' aria-current="page"' : '';
  const newTab = item.external ? '<span aria-hidden="true">↗</span><span class="sr-only">(opens in a new tab)</span>' : '';
  return `<a href="${item.href}"${external}${current}>${ICONS[item.icon] || ''}<span>${escapeHtml(item.label)}</span>${newTab}${badge}</a>`;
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
    <header class="dash-topbar" role="banner">
      <button class="dash-menu-btn icon-btn" type="button" data-dash-menu aria-label="Open menu" aria-expanded="false">${ICONS.menu}</button>
      <a class="dash-logo" aria-label="JOVAN" href="${isAdmin ? 'admin.html' : 'vendor-dashboard.html'}">
        ${mark(22)}${wordmark()}
      </a>
      <button class="dash-search" type="button" data-search-open>
        ${ICONS.search}<span>Search</span><kbd>Ctrl K</kbd>
      </button>
      <div class="dash-top-actions">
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
              <button class="menu-item" type="button" data-copy-store="${escapeHtml(vendor.slug)}">Copy store link</button>`
              : '<a href="vendor-dashboard.html">Open a store</a>'}
            ${demoOn ? '' : '<a href="account.html">My account</a>'}
            <a href="settings.html">Settings &amp; appearance</a>
            ${isAdmin ? '<a href="vendor-dashboard.html">Vendor workspace</a>' : me?.profile?.role === 'admin' ? '<a href="admin.html">Admin console</a>' : ''}
            <a href="support.html">Support</a>
            ${demoOn ? '<a href="index.html">Leave demo</a>' : `<button class="menu-item" type="button" data-signout>${ICONS.logout} Sign out</button>`}
          </div>
        </details>
      </div>
    </header>
    <div class="dash-scrim" data-dash-scrim hidden></div>`;

  const nav = isAdmin ? ADMIN_NAV : VENDOR_NAV.map((i) => i.label === 'BizLedger' ? { ...i, href: bizledgerLink(vendor?.id) } : i);
  shell.insertAdjacentHTML('afterbegin', `
    <aside class="sidebar" id="dash-sidebar">
      <nav class="dash-nav" aria-label="Workspace sections">
        <div class="dash-nav-main">
          ${nav.map((item) => navItem(item, badges)).join('')}
        </div>
        <div class="dash-nav-bottom">
          <a href="index.html">${ICONS.store}<span>Back to JOVAN site</span></a>
          <a href="${isAdmin ? 'admin.html#settings' : 'vendor-settings.html'}"${isActive(isAdmin ? 'admin.html#settings' : 'vendor-settings.html') ? ' aria-current="page"' : ''}>${ICONS.settings}<span>Settings</span></a>
        </div>
      </nav>
    </aside>`);

  // Mobile drawer
  const sidebar = document.getElementById('dash-sidebar');
  const scrim = header.querySelector('[data-dash-scrim]');
  const menuBtn = header.querySelector('[data-dash-menu]');
  const setDrawer = (open) => {
    sidebar.classList.toggle('is-open', open);
    scrim.hidden = !open;
    menuBtn.setAttribute('aria-expanded', String(open));
  };
  menuBtn.addEventListener('click', () => setDrawer(!sidebar.classList.contains('is-open')));
  scrim.addEventListener('click', () => setDrawer(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setDrawer(false); });
  sidebar.addEventListener('click', (e) => { if (e.target.closest('a')) setDrawer(false); });

  // Admin sections share one page, so the highlight follows the address.
  addEventListener('hashchange', () => document.querySelectorAll('.dash-nav a, .mobile-tabbar a').forEach((a) => {
    if (isActive(a.getAttribute('href'))) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }));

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
        ? notes.map((n) => `<a href="${demoOn ? 'vendor-orders.html' : 'account.html'}"><strong style="font-weight:${n.read_at ? '500' : '700'}">${escapeHtml(n.title)}</strong><span class="tiny muted" style="display:block">${escapeHtml((n.body || '').slice(0, 80))}</span></a>`).join('')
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
    const url = storeLink(e.currentTarget.dataset.copyStore);
    try { await navigator.clipboard.writeText(url); toast('Store link copied.', 'success'); }
    catch { toast(url); }
  });
}
