// Shared page chrome. Every page includes <div id="app-header"></div> and,
// for public pages, <div id="app-footer"></div>.
import { withDemo, isDemo } from './demo-data.js';

const PUBLIC_NAV = [
  ['index.html', 'Home'],
  ['marketplace.html', 'Marketplace'],
  ['how-it-works.html', 'How it works'],
  ['ai-studio.html', 'AI Studio'],
  ['pricing.html', 'Pricing'],
  ['support.html', 'Support']
];

const WORKSPACE_NAV = {
  vendor: [
    ['vendor-dashboard.html', 'Overview'],
    ['vendor-orders.html', 'Orders'],
    ['vendor-products.html', 'Products'],
    ['vendor-storefront.html', 'Storefront'],
    ['vendor-analytics.html', 'Analytics'],
    ['vendor-customers.html', 'Customers'],
    ['vendor-reviews.html', 'Reviews'],
    ['vendor-marketing.html', 'Marketing'],
    ['vendor-payouts.html', 'Payouts'],
    ['vendor-settings.html', 'Settings']
  ],
  admin: [
    ['admin.html', 'Overview'],
    ['admin.html#vendors', 'Vendors'],
    ['admin.html#orders', 'Orders'],
    ['admin.html#customers', 'Customers'],
    ['admin.html#payouts', 'Payouts'],
    ['admin.html#reviews', 'Reviews'],
    ['admin.html#feedback', 'Feedback'],
    ['admin.html#support', 'Support'],
    ['admin.html#discounts', 'Discounts'],
    ['admin.html#ai', 'AI drafts'],
    ['admin.html#audit', 'Audit log'],
    ['admin.html#settings', 'Settings']
  ]
};

function currentFile() {
  return location.pathname.split('/').pop() || 'index.html';
}

function brand(href) {
  return `<a class="brand" href="${href}"><img class="brand-mark" src="assets/logo-mark.svg" alt="" width="26" height="26">JOVAN<span class="dot">.</span></a>`;
}

function publicHeader() {
  const file = currentFile();
  const links = PUBLIC_NAV.map(([href, label]) =>
    `<a href="${withDemo(href)}"${file === href ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  return `
  <header class="site-header">
    <div class="container">
      ${brand(withDemo('index.html'))}
      <button class="icon-btn menu-toggle" type="button" aria-label="Toggle navigation" aria-expanded="false" data-menu-toggle>☰</button>
      <nav class="main-nav" aria-label="Primary" data-main-nav>${links}</nav>
      <div class="header-actions">
        <a class="icon-btn" href="${withDemo('settings.html')}" aria-label="Settings">⚙</a>
        <a class="icon-btn" href="${withDemo('cart.html')}" aria-label="Cart">🛒<span class="cart-count" data-cart-count hidden></span></a>
        <a class="icon-btn" href="${withDemo('auth.html')}" aria-label="Sign in" data-account-link>👤</a>
        <a class="btn btn-sm" href="${withDemo('auth.html?mode=signup&role=vendor')}" data-create-store>Create store</a>
      </div>
    </div>
  </header>`;
}

function workspaceHeader(role) {
  return `
  <header class="site-header">
    <div class="container">
      ${brand(withDemo(role === 'admin' ? 'admin.html' : 'vendor-dashboard.html'))}
      <nav class="main-nav" aria-label="Workspace">
        <a href="${withDemo('marketplace.html')}">Marketplace</a>
        <a href="${withDemo(role === 'admin' ? 'admin.html' : 'vendor-dashboard.html')}" aria-current="page">${role === 'admin' ? 'Admin console' : 'Vendor workspace'}</a>
      </nav>
      <div class="header-actions">
        <a class="icon-btn" href="${withDemo('settings.html')}" aria-label="Settings">⚙</a>
        <a class="icon-btn" href="${withDemo('account.html')}" aria-label="Dashboard">👤</a>
        <button class="icon-btn" type="button" aria-label="Sign out" data-signout>⎋</button>
      </div>
    </div>
  </header>`;
}

function sidebar(role) {
  let links = WORKSPACE_NAV[role] || [];
  if (isDemo() && role === 'vendor') links = links.slice(0, 4); // demo covers overview, orders, products, payouts
  const file = currentFile();
  const hash = location.hash;
  return `
  <aside class="sidebar">
    <nav aria-label="Workspace sections">
      <span class="nav-label">${role === 'admin' ? 'Admin' : 'Your store'}</span>
      ${links.map(([href, label]) => {
        const targetFile = href.split('#')[0];
        const active = targetFile === file && (!href.includes('#') || href.endsWith(hash));
        return `<a href="${withDemo(href)}"${active ? ' aria-current="page"' : ''}>${label}</a>`;
      }).join('')}
      ${isDemo() ? '<span class="nav-label" style="margin-top:16px">Demo mode</span><span class="small muted" style="padding:0 10px">Sample data · nothing is saved</span><a href="?demo=0" style="margin-top:8px">Exit demo</a>' : ''}
      ${role === 'vendor' ? `<span class="nav-label">Legacy</span>
        <a href="${withDemo('legacy/JOVAN/vendor/index.html')}" target="_blank" rel="noopener">Old dashboard ↗</a>` : ''}
    </nav>
  </aside>`;
}

function publicFooter() {
  return `
  <footer class="site-footer">
    <div class="container">
      <svg class="loop-divider" viewBox="0 0 1200 44" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path class="loop-path" pathLength="1" d="M0 22 C240 4 420 40 600 22 C780 4 960 40 1200 22" fill="none" stroke="var(--gold)" stroke-width="2" stroke-linecap="round"/>
        <circle class="loop-dot" cx="600" cy="22" r="4" fill="var(--gold)"/>
      </svg>
      <div class="footer-word" aria-hidden="true">JOVAN</div>
    </div>
    <div class="container footer-grid">
      <div>
        ${brand('index.html')}
        <p class="footer-note">For the makers, the finders, and everything in between.</p>
        <p class="footer-note">© ${new Date().getFullYear()} JOVAN · Made by TREVS DESIGN</p>
      </div>
      <nav aria-label="Footer">
        <a href="marketplace.html">Marketplace</a>
        <a href="pricing.html">Pricing</a>
        <a href="how-it-works.html">How it works</a>
        <a href="support.html">Support</a>
        <a href="reviews.html">Rate JOVAN</a>
        <a href="guide.html">Guide</a>
        <a href="settings.html">Settings</a>
        <a href="terms.html">Terms</a>
        <a href="privacy.html">Privacy</a>
        <a href="vendor-agreement.html">Vendor agreement</a>
      </nav>
    </div>
  </footer>`;
}

export function initLayout() {
  // Installable app metadata, injected once on every page.
  if (!document.querySelector('link[rel="manifest"]')) {
    document.head.insertAdjacentHTML('beforeend',
      '<link rel="manifest" href="site.webmanifest"><meta name="theme-color" content="#241a16">');
  }
  const header = document.getElementById('app-header');
  const footer = document.getElementById('app-footer');
  const shell = document.body.dataset.shell || 'public';
  const role = document.body.dataset.role || (shell === 'admin' ? 'admin' : 'vendor');

  // Workspace pages are built by dashboard-shell.js instead.
  if (shell !== 'public') return;

  if (header) header.innerHTML = publicHeader();
  if (footer) footer.innerHTML = publicFooter();

  // Shopping tab bar on phones, for the shopping pages.
  const shopPages = ['index.html', 'marketplace.html', 'product.html', 'store.html', 'cart.html', 'checkout.html', 'order.html', 'account.html'];
  if (shopPages.includes(currentFile()) && !document.querySelector('.shop-tabbar')) {
    const items = [['index.html', 'Home'], ['marketplace.html', 'Search'], ['cart.html', 'Cart'], ['account.html', 'Orders'], ['auth.html', 'Account']];
    document.body.insertAdjacentHTML('beforeend', `
      <nav class="mobile-tabbar shop-tabbar" aria-label="Shop navigation">
        ${items.map(([href, label]) => `<a href="${withDemo(href)}"${currentFile() === href ? ' aria-current="page"' : ''}>${label}</a>`).join('')}
      </nav>`);
    document.body.classList.add('has-shop-tabs');
  }
}
