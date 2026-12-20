// Header behaviour: theme, mobile menu, cart count, account link, sign out.
import { cartCount, onCartChange } from './cart.js';
import { currentUser, signOut } from './auth.js';
import { escapeHtml } from './ui.js';

export function initTheme() {
  // theme-init.js already applied the palette in <head>; resolve "system" once more if needed.
  const choice = document.documentElement.getAttribute('data-theme-choice') || 'system';
  if (choice === 'system') {
    document.documentElement.dataset.theme = (window.matchMedia?.('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  }
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('jovan.theme', next); } catch { /* ignore */ }
}

function paintCart() {
  document.querySelectorAll('[data-cart-count]').forEach((el) => {
    const n = cartCount();
    el.textContent = n > 99 ? '99+' : String(n);
    el.hidden = n === 0;
  });
}

export async function initHeader() {
  document.addEventListener('click', async (e) => {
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

  const accountLink = document.querySelector('[data-account-link]');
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
      document.querySelector('[data-create-store]')?.setAttribute('hidden', '');
    } else {
      document.querySelector('[data-create-store]')?.removeAttribute('hidden');
    }
  }
}
