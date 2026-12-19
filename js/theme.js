// Storefront palettes shared by the vendor editor, public store page and AI Studio.
export const PRESETS = {
  paper:   { label: 'Paper',   paper: '#f7f2e9', surface: '#fffdf8', ink: '#241a16', muted: '#6b5b52', soft: '#f0e8da', accent: '#a64f30' },
  ink:     { label: 'Ink',     paper: '#161311', surface: '#211c18', ink: '#f5ede2', muted: '#b8a99d', soft: '#2c2520', accent: '#e3bd74' },
  market:  { label: 'Market',  paper: '#f4f1e8', surface: '#fffdf5', ink: '#1f2a22', muted: '#5d6b61', soft: '#e7e9dd', accent: '#2f5d46' },
  minimal: { label: 'Minimal', paper: '#fbfbf9', surface: '#ffffff', ink: '#111111', muted: '#666666', soft: '#f0f0ec', accent: '#111111' }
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

export function applyTheme(el, theme) {
  const p = themePalette(theme);
  el.style.setProperty('--paper', p.paper);
  el.style.setProperty('--surface', p.surface);
  el.style.setProperty('--ink', p.ink);
  el.style.setProperty('--ink-muted', p.muted);
  el.style.setProperty('--surface-2', p.soft);
  el.style.setProperty('--terracotta', p.accent);
  el.style.setProperty('--line', p.soft);
  el.style.background = p.paper;
  el.style.color = p.ink;
  return p;
}
