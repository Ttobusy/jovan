import { currentUser } from '../auth.js';
import { $, escapeHtml, toast } from '../ui.js';

// ── Colour roles ─────────────────────────────────────────────────────────
// Every editable slot says where it is used, grouped by purpose.
const TOKEN_GROUPS = [
  { title: 'Backgrounds', items: [
    ['paper', '--paper', 'Page background', 'The page itself'],
    ['surface', '--surface', 'Cards and inputs', 'Panels, forms, dialogs'],
    ['surface2', '--surface-2', 'Recessed areas', 'Table stripes, wells, chips']
  ] },
  { title: 'Text', items: [
    ['ink', '--ink', 'Main text', 'Headings and body copy'],
    ['inkMuted', '--ink-muted', 'Secondary text', 'Hints, captions, meta'],
    ['onPrimary', '--on-primary', 'Text on primary buttons', 'Must contrast with the accent']
  ] },
  { title: 'Lines', items: [
    ['line', '--line', 'Borders and dividers', 'Card edges, table lines']
  ] },
  { title: 'Brand and actions', items: [
    ['accent', '--terracotta', 'Primary buttons and links', 'The JOVAN action colour'],
    ['accentStrong', '--terracotta-strong', 'Button hover', 'A darker accent'],
    ['gold', '--gold', 'Featured and accents', 'Badges, highlights']
  ] },
  { title: 'Status', items: [
    ['forest', '--forest', 'Success / paid', 'Green'],
    ['ochre', '--ochre', 'Warning / pending', 'Amber'],
    ['rust', '--rust', 'Danger / failed', 'Red'],
    ['info', '--info', 'Information', 'Blue']
  ] }
];

const TOKEN_DEFS = TOKEN_GROUPS.flatMap((g) => g.items.map(([key, css, label, hint]) => ({ key, css, label, hint })));
const CUSTOM_DEFAULT = {
  paper: '#f7f2e9', surface: '#fffdf8', surface2: '#f0e8da',
  ink: '#241a16', inkMuted: '#6b5b52', onPrimary: '#fffaf3',
  line: '#e2d6c4', accent: '#a64f30', accentStrong: '#8a3f24', gold: '#d7aa5b',
  forest: '#2f5d46', ochre: '#b0791f', rust: '#9b2d1f', info: '#2d4e6b'
};

// ── Colour maths ────────────────────────────────────────────────────────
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
function bestOn(background) {
  return contrast(background, '#fffaf3') >= contrast(background, '#1c120e') ? '#fffaf3' : '#1c120e';
}

// ── Custom palette storage ──────────────────────────────────────────────
function loadCustom() {
  try {
    const stored = JSON.parse(localStorage.getItem('jovan.customTheme') || '{}');
    const merged = { ...CUSTOM_DEFAULT };
    for (const def of TOKEN_DEFS) {
      if (/^#[0-9a-f]{6}$/i.test(stored[def.key] || '')) merged[def.key] = stored[def.key];
    }
    return merged;
  } catch { return { ...CUSTOM_DEFAULT }; }
}

function saveCustom(tokens) {
  const clean = { ...tokens };
  for (const def of TOKEN_DEFS) {
    if (!/^#[0-9a-f]{6}$/i.test(clean[def.key] || '')) clean[def.key] = CUSTOM_DEFAULT[def.key];
  }
  try {
    localStorage.setItem('jovan.customTheme', JSON.stringify(clean));
    const vars = {};
    for (const def of TOKEN_DEFS) vars[def.css] = clean[def.key];
    localStorage.setItem('jovan.customVars', JSON.stringify(vars));
  } catch { /* storage blocked */ }
  return clean;
}

function applyCustomVars() {
  const tokens = loadCustom();
  for (const def of TOKEN_DEFS) document.documentElement.style.setProperty(def.css, tokens[def.key]);
}
function clearCustomVars() {
  for (const def of TOKEN_DEFS) document.documentElement.style.removeProperty(def.css);
}

const CUSTOM_NAME_KEY = 'jovan.customThemeName';
function loadName() {
  try { return localStorage.getItem(CUSTOM_NAME_KEY) || 'My JOVAN theme'; } catch { return 'My JOVAN theme'; }
}
function saveName(name) {
  try { localStorage.setItem(CUSTOM_NAME_KEY, (name || 'My JOVAN theme').slice(0, 30)); } catch { /* storage blocked */ }
}

const choice = () => {
  try { return localStorage.getItem('jovan.theme') || 'dark'; } catch { return 'dark'; }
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
    { id: 'custom', label: 'Custom', note: loadName(), colors: [c.paper, c.ink, c.accent] }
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
  const checks = [
    ['Main text on page', contrast(c.ink, c.paper)],
    ['Main text on cards', contrast(c.ink, c.surface)],
    ['Button text on accent', contrast(c.onPrimary, c.accent)]
  ];
  el.innerHTML = checks.map(([label, ratio]) => {
    const pass = ratio >= 4.5;
    return `<div style="color:${pass ? 'var(--forest)' : 'var(--rust)'}">${escapeHtml(label)}: ${ratio.toFixed(1)}:1 ${pass ? '✓ AA' : '✗ below AA (4.5:1)'}</div>`;
  }).join('');
}

function renderEditor() {
  const c = loadCustom();
  $('#custom-editor').innerHTML = `
    <h3 style="margin-top:16px">Custom palette</h3>
    <p class="small muted">Choose a colour for each role. Everything updates instantly - no save needed.</p>
    ${TOKEN_GROUPS.map((group) => `
      <fieldset style="margin-bottom:12px">
        <legend>${escapeHtml(group.title)}</legend>
        <div class="grid grid-2">
          ${group.items.map(([key, , label, hint]) => `
            <div class="field" style="margin-bottom:8px">
              <label for="ct-${key}">${escapeHtml(label)}</label>
              <input id="ct-${key}" type="color" value="${c[key]}" style="min-height:42px;padding:4px">
              ${hint ? `<span class="tiny muted">${escapeHtml(hint)}</span>` : ''}
            </div>`).join('')}
        </div>
      </fieldset>`).join('')}
    <div class="field" style="margin-bottom:8px">
      <label for="ct-name">Theme name</label>
      <input id="ct-name" maxlength="30" value="${escapeHtml(loadName())}" placeholder="My JOVAN theme">
      <span class="hint">Shown on the Custom card.</span>
    </div>
    <div id="ct-contrast" class="small" role="status" style="margin-bottom:8px"></div>
    <div class="card card-flat" style="margin-bottom:12px">
      <span class="eyebrow">Preview</span>
      <p style="margin:4px 0">Main text with <a href="#">a link</a> and <span class="muted">secondary text</span>.</p>
      <div class="cluster" style="margin-block:8px">
        <button class="btn btn-sm" type="button">Primary</button>
        <button class="btn btn-sm btn-secondary" type="button">Secondary</button>
        <span class="badge badge-paid">Paid</span>
        <span class="badge badge-pending">Pending</span>
        <span class="badge badge-failed">Failed</span>
      </div>
      <div class="field" style="margin:0"><label for="ct-preview-input">Input</label><input id="ct-preview-input" placeholder="Type here"></div>
    </div>
    <div class="cluster">
      <button class="btn btn-sm" type="button" id="ct-save">Save as my theme</button>
      <button class="btn btn-sm btn-secondary" type="button" id="ct-reset">Reset to JOVAN colours</button>
    </div>`;

  for (const def of TOKEN_DEFS) {
    $(`#ct-${def.key}`).addEventListener('input', () => {
      const tokens = { ...loadCustom(), [def.key]: $(`#ct-${def.key}`).value };
      if (def.key === 'accent') {
        tokens.onPrimary = bestOn(tokens.accent);
        const op = $('#ct-onPrimary');
        if (op) op.value = tokens.onPrimary;
      }
      saveCustom(tokens);
      if (choice() === 'custom') applyCustomVars();
      updateContrast();
    });
  }
  $('#ct-name').addEventListener('input', () => {
    saveName($('#ct-name').value);
    renderThemeCards();
    paint();
  });
  $('#ct-save').addEventListener('click', () => {
    saveCustom(loadCustom());
    saveName($('#ct-name').value);
    try { localStorage.setItem('jovan.theme', 'custom'); } catch { /* storage blocked */ }
    renderThemeCards();
    paint();
    toast('Saved. This is your theme until you change it.', 'success');
  });
  $('#ct-reset').addEventListener('click', () => {
    saveCustom({ ...CUSTOM_DEFAULT });
    renderThemeCards();
    renderEditor();
    paint();
    toast('Custom palette reset.', 'success');
  });
  updateContrast();
}

function syncEditor() {
  const c = loadCustom();
  for (const def of TOKEN_DEFS) {
    const input = $(`#ct-${def.key}`);
    if (input) input.value = c[def.key];
  }
  updateContrast();
}

function paint() {
  const current = choice();
  document.documentElement.dataset.theme = resolved(current);
  document.documentElement.dataset.themeChoice = current;
  if (current === 'custom') {
    applyCustomVars();
    try { if (!localStorage.getItem('jovan.customVars')) saveCustom(loadCustom()); } catch { /* storage blocked */ }
  } else {
    clearCustomVars();
  }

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
  if (id === 'custom') {
    try {
      // Keep both keys in sync so every page (and the pre-paint init) can load custom colours.
      if (!localStorage.getItem('jovan.customTheme')) saveCustom({ ...CUSTOM_DEFAULT });
      else if (!localStorage.getItem('jovan.customVars')) saveCustom(loadCustom());
    } catch { /* storage blocked */ }
  }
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
    for (const key of ['jovan.cart.v1', 'jovan.theme', 'jovan.customTheme', 'jovan.customVars', 'jovan.demo']) localStorage.removeItem(key);
    sessionStorage.removeItem('jovan.demo');
  } catch { /* storage blocked */ }
  toast('Local data cleared.', 'success');
  setTimeout(() => location.reload(), 600);
});
  // Lite mode
  const lite = $('#lite-toggle');
  if (lite) {
    try { lite.checked = localStorage.getItem('jovan.lite') === '1' || document.documentElement.classList.contains('lite-mode'); } catch { lite.checked = document.documentElement.classList.contains('lite-mode'); }
    lite.addEventListener('change', () => {
      try { localStorage.setItem('jovan.lite', lite.checked ? '1' : '0'); } catch {}
      document.documentElement.classList.toggle('lite-mode', lite.checked);
      toast(lite.checked ? 'Lite mode is on.' : 'Lite mode is off.', 'success');
    });
  }
