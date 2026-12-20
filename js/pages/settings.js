import { currentUser } from '../auth.js';
import { $, escapeHtml, toast } from '../ui.js';

const CUSTOM_DEFAULT = { paper: '#f7f2e9', ink: '#241a16', accent: '#a64f30' };
const CUSTOM_PROPS = ['--paper', '--ink', '--terracotta', '--on-primary'];

// ── Custom palette helpers ────────────────────────────────────────────────
function loadCustom() {
  try {
    const c = JSON.parse(localStorage.getItem('jovan.customTheme') || '{}');
    return c && c.paper && c.ink && c.accent ? { ...CUSTOM_DEFAULT, ...c } : { ...CUSTOM_DEFAULT };
  } catch { return { ...CUSTOM_DEFAULT }; }
}

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function relLum(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const l1 = relLum(a), l2 = relLum(b);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}
function onPrimary(accent) {
  return contrast(accent, '#fffaf3') >= contrast(accent, '#1c120e') ? '#fffaf3' : '#1c120e';
}

function saveCustom(base) {
  const value = { ...base, onPrimary: onPrimary(base.accent) };
  try { localStorage.setItem('jovan.customTheme', JSON.stringify(value)); } catch { /* storage blocked */ }
  return value;
}
function applyCustomVars() {
  const c = loadCustom();
  const root = document.documentElement;
  root.style.setProperty('--paper', c.paper);
  root.style.setProperty('--ink', c.ink);
  root.style.setProperty('--terracotta', c.accent);
  root.style.setProperty('--on-primary', c.onPrimary || onPrimary(c.accent));
}
function clearCustomVars() {
  for (const p of CUSTOM_PROPS) document.documentElement.style.removeProperty(p);
}

const choice = () => {
  try { return localStorage.getItem('jovan.theme') || 'system'; } catch { return 'system'; }
};
const resolved = (id) => id === 'system'
  ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  : id;

function themeList() {
  const c = loadCustom();
  return [
    { id: 'system', label: 'System', note: 'Follows your device', colors: ['#f7f2e9', '#241a16', '#a64f30'] },
    { id: 'light', label: 'Paper', note: 'The JOVAN default', colors: ['#f7f2e9', '#fffdf8', '#a64f30'] },
    { id: 'dark', label: 'Ink', note: 'Dark and warm', colors: ['#14100e', '#1e1815', '#e07a55'] },
    { id: 'harmattan', label: 'Harmattan', note: 'Dusty gold', colors: ['#f3e7cf', '#d8c3a2', '#9c4a2a'] },
    { id: 'market', label: 'Market', note: 'Sage and clay', colors: ['#eef0e6', '#2f5d46', '#a64f30'] },
    { id: 'clay', label: 'Clay', note: 'Soft terracotta', colors: ['#f6ece4', '#eeddd1', '#a64f30'] },
    { id: 'midnight', label: 'Midnight', note: 'Navy and gold', colors: ['#10151c', '#202b36', '#e3bd74'] },
    { id: 'custom', label: 'Custom', note: 'Your own colours', colors: [c.paper, c.ink, c.accent] }
  ];
}

// ── Rendering ─────────────────────────────────────────────────────────────
function renderThemeCards() {
  $('#theme-grid').innerHTML = themeList().map((t) => `
    <button class="theme-card" type="button" data-theme-card="${t.id}" aria-pressed="false">
      <span class="theme-swatch" aria-hidden="true">${t.colors.map((c) => `<span style="background:${c}"></span>`).join('')}</span>
      <strong>${escapeHtml(t.label)}</strong>
      <span class="tiny muted" style="display:block">${escapeHtml(t.note)}</span>
    </button>`).join('');
}

function updateContrast() {
  const el = $('#ct-contrast');
  if (!el) return;
  const c = loadCustom();
  const ratio = contrast(c.ink, c.paper);
  const aa = ratio >= 4.5;
  el.innerHTML = `Text on background: <strong>${ratio.toFixed(1)}:1</strong> - ${aa
    ? 'passes AA.'
    : 'below AA (4.5:1). Try darker text or a lighter background.'}`;
  el.style.color = aa ? 'var(--forest)' : 'var(--rust)';
}

function syncEditor() {
  const c = loadCustom();
  if (!$('#ct-paper')) return;
  $('#ct-paper').value = c.paper;
  $('#ct-ink').value = c.ink;
  $('#ct-accent').value = c.accent;
  updateContrast();
}

function renderEditor() {
  const c = loadCustom();
  $('#custom-editor').innerHTML = `
    <h3 style="margin-top:16px">Custom palette</h3>
    <p class="small muted" style="margin-bottom:8px">Pick three colours - shades and button text are worked out for you.</p>
    <div class="grid grid-2">
      <div class="field"><label for="ct-paper">Background</label><input id="ct-paper" type="color" value="${c.paper}" style="min-height:44px;padding:4px"></div>
      <div class="field"><label for="ct-ink">Text</label><input id="ct-ink" type="color" value="${c.ink}" style="min-height:44px;padding:4px"></div>
      <div class="field"><label for="ct-accent">Accent (buttons)</label><input id="ct-accent" type="color" value="${c.accent}" style="min-height:44px;padding:4px"></div>
    </div>
    <p class="small" id="ct-contrast" role="status"></p>
    <button class="btn btn-sm btn-secondary" type="button" id="ct-reset">Reset to JOVAN colours</button>`;

  for (const key of ['paper', 'ink', 'accent']) {
    $(`#ct-${key}`).addEventListener('input', () => {
      saveCustom({ ...loadCustom(), [key]: $(`#ct-${key}`).value });
      if (choice() === 'custom') applyCustomVars();
      renderThemeCards();
      paint();
      updateContrast();
    });
  }
  $('#ct-reset').addEventListener('click', () => {
    saveCustom({ ...CUSTOM_DEFAULT });
    renderEditor();
    renderThemeCards();
    paint();
    toast('Custom palette reset.', 'success');
  });
  updateContrast();
}

function paint() {
  const current = choice();
  document.documentElement.dataset.theme = resolved(current);
  document.documentElement.dataset.themeChoice = current;
  if (current === 'custom') applyCustomVars(); else clearCustomVars();

  document.querySelectorAll('[data-theme-card]').forEach((card) => {
    card.setAttribute('aria-pressed', String(card.dataset.themeCard === current));
  });
  const editor = $('#custom-editor');
  if (editor) {
    editor.hidden = current !== 'custom';
    if (!editor.hidden) syncEditor();
  }
}

function setTheme(id) {
  if (id === 'custom' && !localStorage.getItem('jovan.customTheme')) saveCustom({ ...CUSTOM_DEFAULT });
  try { localStorage.setItem('jovan.theme', id); } catch { /* storage blocked */ }
  paint();
  const label = themeList().find((t) => t.id === id)?.label || id;
  toast(`Theme: ${label}`, 'success');
}

renderThemeCards();
renderEditor();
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
    for (const key of ['jovan.cart.v1', 'jovan.theme', 'jovan.customTheme', 'jovan.demo']) localStorage.removeItem(key);
    sessionStorage.removeItem('jovan.demo');
  } catch { /* storage blocked */ }
  toast('Local data cleared.', 'success');
  setTimeout(() => location.reload(), 600);
});
