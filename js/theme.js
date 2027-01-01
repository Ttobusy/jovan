// Storefront palettes shared by the vendor editor, public store page and AI Studio.
export const PRESETS = {
  paper:   { label: 'Paper',   paper: '#f7f2e9', surface: '#fffdf8', ink: '#241a16', muted: '#6b5b52', soft: '#f0e8da', accent: '#a64f30' },
  ink:     { label: 'Ink',     paper: '#161311', surface: '#211c18', ink: '#f5ede2', muted: '#b8a99d', soft: '#2c2520', accent: '#e3bd74' },
  market:  { label: 'Market',  paper: '#f4f1e8', surface: '#fffdf5', ink: '#1f2a22', muted: '#5d6b61', soft: '#e7e9dd', accent: '#2f5d46' },
  minimal: { label: 'Minimal', paper: '#fbfbf9', surface: '#ffffff', ink: '#111111', muted: '#666666', soft: '#f0f0ec', accent: '#111111' },
  harmattan: { label: 'Harmattan', paper: '#f3e7cf', surface: '#fff9ec', ink: '#2b1d12', muted: '#725b45', soft: '#eaddc2', accent: '#9c4a2a' },
  clay: { label: 'Clay', paper: '#f6ece4', surface: '#fffaf5', ink: '#2a1a14', muted: '#75584c', soft: '#eeddd1', accent: '#a64f30' },
  midnight: { label: 'Midnight', paper: '#10151c', surface: '#172029', ink: '#e9eef4', muted: '#a3b1bf', soft: '#202b36', accent: '#e3bd74' }
};

export function themePalette(theme = {}) {
  const base = PRESETS[theme.preset] || PRESETS.paper;
  const custom = theme.palette && typeof theme.palette === 'object' ? theme.palette : {};
  const merged = { ...base };
  for (const key of Object.keys(base)) {
    if (typeof custom[key] === 'string' && /^#[0-9a-f]{6}$/i.test(custom[key])) merged[key] = custom[key];
  }
  if (/^#[0-9a-f]{6}$/i.test(theme.accent || '')) merged.accent = theme.accent;
  return merged;
}

/** Dark or light lettering, whichever reads better on a colour. */
export function readableOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (light + 0.05) > (light + 0.05) / 0.0567 ? '#fffaf3' : '#1c120e'; // 0.0567 is the dark ink's own brightness + .05
}

export function applyTheme(el, theme) {
  const p = themePalette(theme);
  el.style.setProperty('--paper', p.paper);
  el.style.setProperty('--surface', p.surface);
  el.style.setProperty('--ink', p.ink);
  el.style.setProperty('--ink-muted', p.muted);
  el.style.setProperty('--surface-2', p.soft);
  el.style.setProperty('--terracotta', p.accent);
  el.style.setProperty('--terracotta-strong', `color-mix(in srgb, ${p.accent} 84%, ${p.ink})`);
  el.style.setProperty('--on-primary', readableOn(p.accent));
  el.style.setProperty('--line', p.soft);
  el.style.background = p.paper;
  el.style.color = p.ink;
  return p;
}
