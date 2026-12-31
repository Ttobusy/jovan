// Header behaviour: theme, mobile menu, cart count, account link, sign out.
import { cartCount, onCartChange } from './cart.js';
import { currentUser, signOut } from './auth.js';
import { escapeHtml } from './ui.js';

const THEME_VARS = ['--paper','--surface','--surface-2','--ink','--ink-muted','--on-primary','--line','--terracotta','--terracotta-strong','--gold','--forest','--ochre','--rust','--info'];
function clearCustomVars() { THEME_VARS.forEach((v) => document.documentElement.style.removeProperty(v)); }

export function initTheme() {
  // theme-init.js already applied the palette in <head>; only resolve "system".
  const choice = document.documentElement.getAttribute('data-theme-choice') || localStorage.getItem('jovan.theme') || 'dark';
  if (choice === 'custom') return; // already applied by theme-init.js
  clearCustomVars();
  if (choice === 'system') {
    document.documentElement.dataset.theme = (window.matchMedia?.('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    document.documentElement.dataset.themeChoice = 'system';
  }
}

function toggleTheme() {
  const resolved = document.documentElement.dataset.theme;
  // Quick toggle flips between light and dark and clears leaked custom vars.
  const next = (resolved === 'dark' || resolved === 'midnight') ? 'light' : 'dark';
  clearCustomVars();
  document.documentElement.dataset.theme = next;
  document.documentElement.dataset.themeChoice = next;
  try { localStorage.setItem('jovan.theme', next); } catch { /* ignore */ }
}

function paintCart() {
  document.querySelectorAll('[data-cart-count]').forEach((el) => {
    const n = cartCount();
    el.textContent = n > 99 ? '99+' : String(n);
    el.hidden = n === 0;
  });
}

let brandTaps = 0;
let brandTapTimer = 0;
function spinBrandMark(target) {
  const mark = target?.closest?.('.brand')?.querySelector('.brand-mark') || document.querySelector('.brand-mark');
  if (!mark) return;
  mark.classList.remove('is-spinning');
  // restart animation
  void mark.getBoundingClientRect();
  mark.classList.add('is-spinning');
}

export async function initHeader() {
  document.addEventListener('click', async (e) => {
    const brand = e.target.closest('.brand-mark, .brand');
    if (brand && e.target.closest('.brand-mark')) {
      brandTaps += 1;
      clearTimeout(brandTapTimer);
      brandTapTimer = setTimeout(() => { brandTaps = 0; }, 900);
      if (brandTaps >= 3) { brandTaps = 0; spinBrandMark(brand); }
    }
    const themeBtn = e.target.closest('[data-theme-toggle]');
    if (themeBtn) toggleTheme();

    const menuBtn = e.target.closest('[data-menu-toggle]');
    if (menuBtn) {
      const nav = document.querySelector('[data-main-nav]');
      const open = nav?.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', String(Boolean(open)));
    }

    if (e.target.closest('[data-signout]')) {
      await signOut();
      location.href = 'index.html';
    }
  });

  paintCart();
  onCartChange(paintCart);
  initVerticalTabs();

  const accountLink = document.querySelector('[data-account-link]');
  // Chrome-style sliding indicator on the vertical workspace tabs.
  if (accountLink) {
    const me = await currentUser().catch(() => null);
    if (me) {
      const home = me.profile?.role === 'vendor' ? 'vendor-dashboard.html'
        : me.profile?.role === 'admin' ? 'admin.html' : 'account.html';
      const first = (me.profile?.full_name || '').trim().split(/\s+/)[0] || 'Dashboard';
      accountLink.href = home;
      accountLink.classList.add('nav-account');
      accountLink.innerHTML = escapeHtml(first);
      accountLink.setAttribute('aria-label', `Go to your dashboard as ${first}`);
      document.querySelectorAll('[data-create-store]').forEach((el) => el.setAttribute('hidden', ''));
    } else {
      document.querySelectorAll('[data-create-store]').forEach((el) => el.removeAttribute('hidden'));
    }
  }
}

function initVerticalTabs() {
  const nav = document.querySelector('.sidebar nav');
  if (!nav || nav.querySelector('.nav-indicator')) return;

  const indicator = document.createElement('span');
  indicator.className = 'nav-indicator';
  indicator.setAttribute('aria-hidden', 'true');
  nav.prepend(indicator);

  const links = [...nav.querySelectorAll('a')].filter((a) => a.target !== '_blank');
  const moveTo = (link) => {
    if (!link) return;
    indicator.style.transform = `translateY(${link.offsetTop}px)`;
    indicator.style.height = `${link.offsetHeight}px`;
    indicator.style.opacity = '1';
  };

  moveTo(nav.querySelector('a[aria-current="page"]') || links[0]);
  links.forEach((a) => a.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    moveTo(a);
    if (a.getAttribute('aria-current') === 'page') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    e.preventDefault();
    setTimeout(() => { window.location.href = a.href; }, 170);
  }));
  window.addEventListener('resize', () => moveTo(nav.querySelector('a[aria-current="page"]') || links[0]));
}
