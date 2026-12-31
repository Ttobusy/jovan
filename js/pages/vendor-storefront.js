import { supabase } from '../supabase.js';
import { $, escapeHtml, formatDate, setBusy, statusClass, statusLabel, toast, emptyState } from '../ui.js';
import { formatNaira, parseNairaInput } from '../money.js';
import { vendorContext, getCategories } from './vendor-common.js';

import { PRESETS, themePalette } from '../theme.js';

const ctx = await vendorContext();

let vendor;
let me;
let categories = [];
let theme = {};

async function init() {
  if (ctx.demo) {
    document.querySelector('#main').innerHTML = '<div class="card" style="max-width:560px"><h2 class="mt-0">Storefront editing is not part of the demo</h2><p class="muted">The demo covers the overview, orders, products and payouts. Open those from the sidebar, or exit demo to use your real workspace.</p><a class="btn btn-secondary" href="vendor-dashboard.html?demo=1">Back to the demo dashboard</a></div>';
    return;
  }
  ({ vendor, me } = ctx);
  categories = await getCategories();
  theme = vendor.theme && typeof vendor.theme === 'object' ? { ...vendor.theme } : {};
  if (!PRESETS[theme.preset]) theme.preset = 'paper';
  if (!/^#[0-9a-f]{6}$/i.test(theme.accent || '')) theme.accent = PRESETS[theme.preset].accent;

  $('#view-store').href = `store.html?slug=${encodeURIComponent(vendor.slug)}`;
  $('#sf-name').value = vendor.name;
  $('#sf-slug').value = vendor.slug;
  $('#sf-tagline').value = vendor.tagline || '';
  $('#sf-about').value = vendor.about || '';
  $('#sf-category').innerHTML = categories.map((c) => `<option value="${c.id}"${c.id === vendor.category_id ? ' selected' : ''}>${escapeHtml(c.name)}</option>`).join('');
  $('#sf-delivery').value = vendor.delivery_fee_kobo ? vendor.delivery_fee_kobo / 100 : '';
  $('#sf-free').value = vendor.free_delivery_threshold_kobo ? vendor.free_delivery_threshold_kobo / 100 : '';
  $('#sf-headline').value = theme.headline || '';
  syncColorInputs();

  renderPresets();
  renderStatus();
  renderPreview();
  await loadVersions();

  $('#preset-grid').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preset]');
    if (!btn) return;
    theme.preset = btn.dataset.preset;
    theme.palette = {};
    theme.accent = PRESETS[theme.preset].accent;
    syncColorInputs();
    renderPresets(); renderPreview();
  });
  for (const key of ['accent', 'paper', 'ink', 'surface']) {
    $('#sf-' + key)?.addEventListener('input', () => {
      const value = $('#sf-' + key).value;
      if (key === 'accent') theme.accent = value;
      else theme.palette = { ...(theme.palette || {}), [key]: value };
      renderPreview();
    });
  }
  $('#sf-headline').addEventListener('input', renderPreview);
  $('#sf-name').addEventListener('input', renderPreview);
  $('#sf-tagline').addEventListener('input', renderPreview);

  $('#storefront-form').addEventListener('submit', save);
  $('#publish-btn').addEventListener('click', () => setStatus('published'));
  $('#unpublish-btn').addEventListener('click', () => setStatus('draft'));
}

function renderPresets() {
  $('#preset-grid').innerHTML = Object.entries(PRESETS).map(([id, p]) => `
    <button type="button" class="template-card" data-preset="${id}" aria-pressed="${theme.preset === id}">
      <span class="template-swatch" style="background:linear-gradient(135deg, ${p.paper} 55%, ${p.accent} 55%)"></span>
      <strong>${p.label}</strong>
    </button>`).join('');
}

function renderStatus() {
  $('#status-badge').className = `badge ${statusClass(vendor.status)}`;
  $('#status-badge').textContent = statusLabel(vendor.status);
  $('#status-help').textContent = vendor.status === 'published'
    ? 'Your store and active products are visible to customers.'
    : vendor.status === 'suspended'
      ? 'Your store is suspended. Contact support.'
      : 'Only you can see your store until you publish it.';
  $('#publish-btn').disabled = vendor.status === 'published' || vendor.status === 'suspended';
  $('#unpublish-btn').disabled = vendor.status !== 'published';
}

function palette() {
  return themePalette(theme);
}

function syncColorInputs() {
  const p = palette();
  for (const key of ['accent', 'paper', 'ink', 'surface']) {
    const input = $('#sf-' + key);
    if (input) input.value = p[key];
  }
}

function renderPreview() {
  const p = palette();
  $('#mini-hero').style.background = p.paper;
  $('#mini-hero').style.color = p.ink;
  $('#mini-eyebrow').style.color = p.accent;
  $('#mini-eyebrow').textContent = $('#sf-name').value || 'Your store';
  $('#mini-title').textContent = $('#sf-headline').value || 'Made with care. Found right here.';
  $('#mini-title').style.color = p.ink;
  $('#mini-sub').textContent = $('#sf-tagline').value || 'Your story, your collection, your way.';
  $('#mini-sub').style.color = p.ink;
  $('#mini-cta').style.background = p.accent;
  $('#mini-cta').style.color = p.paper;
  $('#mini-products').style.background = p.soft;
  $('#mini-products').innerHTML = [1, 2, 3].map(() => `<span style="aspect-ratio:1;border-radius:6px;background:${p.paper};border:1px dashed ${p.ink}33"></span>`).join('');
}

async function upload(file, folder) {
  if (!file) return null;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { toast('Use JPEG, PNG or WebP.', 'error'); return null; }
  if (file.size > 5 * 1024 * 1024) { toast('Image must be under 5MB.', 'error'); return null; }
  const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-60);
  const path = `${me.user.id}/${folder}-${Date.now()}-${safe}`;
  const { error } = await supabase.storage.from('store-assets').upload(path, file, { cacheControl: '31536000' });
  if (error) { toast(error.message, 'error'); return null; }
  return supabase.storage.from('store-assets').getPublicUrl(path).data.publicUrl;
}

async function save(e) {
  e.preventDefault();
  const btn = $('#save-storefront');
  setBusy(btn, true, 'Saving…');

  const logo = await upload($('#sf-logo').files[0], 'logo');
  const banner = await upload($('#sf-banner').files[0], 'banner');
  const delivery = $('#sf-delivery').value ? parseNairaInput($('#sf-delivery').value) : 0;
  const free = $('#sf-free').value ? parseNairaInput($('#sf-free').value) : null;

  const patch = {
    name: $('#sf-name').value.trim(),
    slug: $('#sf-slug').value.trim(),
    tagline: $('#sf-tagline').value.trim() || null,
    about: $('#sf-about').value.trim() || null,
    category_id: $('#sf-category').value || null,
    delivery_fee_kobo: delivery ?? 0,
    free_delivery_threshold_kobo: free || null,
    theme: { ...theme, headline: $('#sf-headline').value.trim() || null }
  };
  if (logo) patch.logo_url = logo;
  if (banner) patch.banner_url = banner;

  const { error } = await supabase.from('vendors').update(patch).eq('id', vendor.id);
  setBusy(btn, false);
  btn.textContent = 'Save storefront';
  if (error) return toast(error.code === '23505' ? 'That store link is already taken.' : error.message, 'error');
  toast('Storefront saved.', 'success');
  Object.assign(vendor, patch);
  $('#view-store').href = `store.html?slug=${encodeURIComponent(patch.slug)}`;
}

async function setStatus(status) {
  const { error } = await supabase.from('vendors').update({ status }).eq('id', vendor.id);
  if (error) return toast(error.message, 'error');
  vendor.status = status;
  renderStatus();
  toast(status === 'published' ? 'Your store is live.' : 'Your store is hidden.', 'success');
}

async function loadVersions() {
  const { data } = await supabase.from('storefront_versions')
    .select('id, source, created_at').eq('vendor_id', vendor.id)
    .order('created_at', { ascending: false }).limit(10);
  $('#versions-list').innerHTML = !data?.length
    ? emptyState('No saved versions yet.', 'AI Studio publishes and manual saves appear here.')
    : `<ul style="list-style:none;padding:0;margin:0">${data.map((v) => `
        <li style="display:flex;justify-content:space-between;gap:8px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)">
          <span class="small"><span class="badge badge-info">${escapeHtml(v.source)}</span> ${formatDate(v.created_at, true)}</span>
          <button class="btn btn-sm btn-secondary" data-restore="${v.id}">Restore</button>
        </li>`).join('')}</ul>`;

  document.querySelectorAll('[data-restore]').forEach((b) => b.addEventListener('click', async () => {
    const { data: version } = await supabase.from('storefront_versions').select('snapshot').eq('id', b.dataset.restore).maybeSingle();
    if (!version?.snapshot) return;
    const { error } = await supabase.from('vendors').update({ theme: { ...version.snapshot, offer: vendor.theme?.offer, pins: vendor.theme?.pins } }).eq('id', vendor.id);
    if (error) return toast(error.message, 'error');
    await supabase.from('storefront_versions').insert({ vendor_id: vendor.id, created_by: me.user.id, source: 'restore', snapshot: version.snapshot });
    toast('Version restored.', 'success');
    setTimeout(() => location.reload(), 600);
  }));
}

// Last, so everything above exists before the page starts.
if (ctx?.vendor) init(); else if (ctx) location.replace('vendor-dashboard.html');
