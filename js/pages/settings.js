import { currentUser } from '../auth.js';
import { $, escapeHtml, toast } from '../ui.js';

const THEMES = [
  { id: 'system', label: 'System', note: 'Follows your device', colors: ['#f7f2e9', '#241a16', '#a64f30'] },
  { id: 'light', label: 'Paper', note: 'The JOVAN default', colors: ['#f7f2e9', '#fffdf8', '#a64f30'] },
  { id: 'dark', label: 'Ink', note: 'Dark and warm', colors: ['#14100e', '#1e1815', '#e07a55'] },
  { id: 'harmattan', label: 'Harmattan', note: 'Dusty gold', colors: ['#f3e7cf', '#d8c3a2', '#9c4a2a'] },
  { id: 'market', label: 'Market', note: 'Sage and clay', colors: ['#eef0e6', '#2f5d46', '#a64f30'] },
  { id: 'clay', label: 'Clay', note: 'Soft terracotta', colors: ['#f6ece4', '#eeddd1', '#a64f30'] },
  { id: 'midnight', label: 'Midnight', note: 'Navy and gold', colors: ['#10151c', '#202b36', '#e3bd74'] }
];

const choice = () => {
  try { return localStorage.getItem('jovan.theme') || 'system'; } catch { return 'system'; }
};
const resolved = (id) => id !== 'system' ? id
  : (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

function paint() {
  const current = choice();
  document.documentElement.dataset.theme = resolved(current);
  document.documentElement.dataset.themeChoice = current;
  document.querySelectorAll('[data-theme-card]').forEach((card) => {
    card.setAttribute('aria-pressed', String(card.dataset.themeCard === current));
  });
}

function setTheme(id) {
  try { localStorage.setItem('jovan.theme', id); } catch { /* storage blocked */ }
  paint();
  const label = THEMES.find((t) => t.id === id)?.label || id;
  toast(`Theme: ${label}`, 'success');
}

$('#theme-grid').innerHTML = THEMES.map((t) => `
  <button class="theme-card" type="button" data-theme-card="${t.id}" aria-pressed="false">
    <span class="theme-swatch" aria-hidden="true">${t.colors.map((c) => `<span style="background:${c}"></span>`).join('')}</span>
    <strong>${escapeHtml(t.label)}</strong>
    <span class="tiny muted" style="display:block">${escapeHtml(t.note)}</span>
  </button>`).join('');
$('#theme-grid').addEventListener('click', (e) => {
  const card = e.target.closest('[data-theme-card]');
  if (card) setTheme(card.dataset.themeCard);
});
paint();

// Follow the system choice live while "System" is selected.
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
  if (choice() === 'system') paint();
});

// ── Account ───────────────────────────────────────────────────────────────
const me = await currentUser().catch(() => null);
if (me) {
  const first = escapeHtml((me.profile?.full_name || '').split(/\s+/)[0] || 'there');
  const workspace = me.profile?.role === 'admin'
    ? '<a class="btn btn-sm btn-secondary" href="admin.html">Admin console</a>'
    : '<a class="btn btn-sm btn-secondary" href="vendor-dashboard.html">Vendor workspace</a>';
  $('#account-settings').innerHTML = `
    <p style="margin:0 0 12px"><strong>Hello, ${first}.</strong><br><span class="small muted">${escapeHtml(me.user.email || '')}</span></p>
    <div class="cluster">
      <a class="btn btn-sm" href="account.html">My account</a>
      ${workspace}
      <button class="btn btn-sm btn-ghost" type="button" data-signout>Sign out</button>
    </div>`;
  document.querySelectorAll('[data-requires-account]').forEach((el) => el.setAttribute('href', 'account.html'));
} else {
  $('#account-settings').innerHTML = `
    <p class="small muted">You are not signed in. Your settings on this page still work.</p>
    <div class="cluster">
      <a class="btn btn-sm" href="auth.html">Sign in</a>
      <a class="btn btn-sm btn-secondary" href="auth.html?mode=signup">Create account</a>
    </div>`;
  document.querySelectorAll('[data-requires-account]').forEach((el) => el.setAttribute('href', 'auth.html'));
}

// ── Local data ────────────────────────────────────────────────────────────
$('#clear-local').addEventListener('click', () => {
  if (!confirm('Clear your cart, theme choice and demo data on this device? You stay signed in.')) return;
  try {
    for (const key of ['jovan.cart.v1', 'jovan.theme', 'jovan.demo']) localStorage.removeItem(key);
    for (const key of ['jovan.demo']) sessionStorage.removeItem(key);
  } catch { /* storage blocked */ }
  toast('Local data cleared.', 'success');
  setTimeout(() => location.reload(), 600);
});
