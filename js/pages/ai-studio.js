import { supabase } from '../supabase.js';
import { DRAFTS } from '../plans.js';
import { api } from '../api.js';
import { $, escapeHtml, formatDate, setBusy, toast } from '../ui.js';
import { vendorContext } from './vendor-common.js';
import { themePalette } from '../theme.js';

const TEMPLATES = [
  ['editorial', 'Editorial'], ['market', 'Market'], ['midnight', 'Midnight'], ['minimal', 'Minimal']
];
// Mood swatches for the studio (the storefront itself gets these palettes
// from api/_lib/draft.js; these are just the little preview strips).
const MOOD_SWATCHES = {
  editorial: { paper: '#f7f2e9', accent: '#a64f30' },
  market: { paper: '#f4f1e8', accent: '#2f5d46' },
  midnight: { paper: '#161311', accent: '#e3bd74' },
  minimal: { paper: '#fbfbf9', accent: '#111111' }
};
let template = 'editorial';
let sessionId = null;
let lastBrief = '';

const ctx = await vendorContext().catch(() => null);
if (ctx?.vendor) {
  $('#studio-gate').hidden = true;
  $('#studio-app').hidden = false;
  init(ctx);
} else if (ctx) {
  $('#studio-gate').querySelector('.card').innerHTML = `
    <h2>Open your studio</h2>
    <p class="muted">You are signed in, but you do not have a store yet. It takes one minute and costs nothing.</p>
    <a class="btn" href="vendor-dashboard.html">Open a store</a>`;
}

function renderTemplates() {
  $('#template-grid').innerHTML = TEMPLATES.map(([id, label]) => {
    const p = MOOD_SWATCHES[id] || MOOD_SWATCHES.editorial;
    return `<button type="button" class="template-card" data-template="${id}" aria-pressed="${template === id}">
      <span class="template-swatch" style="background:linear-gradient(135deg, ${p.paper} 55%, ${p.accent} 55%)"></span>
      <strong>${label}</strong>
    </button>`;
  }).join('');
  document.querySelectorAll('[data-template]').forEach((b) => b.addEventListener('click', () => {
    template = b.dataset.template; renderTemplates();
  }));
}

async function init({ me, vendor }) {
  renderTemplates();
  const period = new Date().toISOString().slice(0, 8) + '01';
  const { data: usage } = await supabase.from('ai_usage').select('used, limit_count').eq('vendor_id', vendor.id).eq('period', period).maybeSingle();
  $('#credit-note').textContent = `${usage?.used ?? 0} of ${usage?.limit_count ?? (DRAFTS[vendor.plan] || 5)} drafts used this month.`;

  document.querySelectorAll('[data-example]').forEach((b) => b.addEventListener('click', () => {
    $('#brief').value = b.dataset.example;
    $('#brief').focus();
  }));
  $('#studio-form').addEventListener('submit', (e) => { e.preventDefault(); generate(); });
  $('#regenerate-btn').addEventListener('click', generate);
  $('#publish-btn').addEventListener('click', publish);
  await loadHistory();
}

async function generate() {
  const brief = $('#brief').value.trim();
  if (brief.length < 10) return toast('Tell us a little more (10+ characters).', 'error');
  const btn = $('#generate-btn');
  setBusy(btn, true, 'Designing…');
  try {
    const result = await api('/api/ai-studio?action=generate', { method: 'POST', body: { brief, template } });
    sessionId = result.session_id;
    lastBrief = brief;
    renderDraft(result.draft, result.source);
    $('#publish-btn').disabled = false;
    $('#regenerate-btn').disabled = false;
    toast(result.source === 'ai' ? 'Draft ready.' : 'Template draft ready. Connect an AI key for richer copy.', 'success');
    await loadHistory();
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    setBusy(btn, false);
    btn.textContent = 'Generate my storefront';
  }
}

function renderDraft(draft, source) {
  const p = themePalette(draft);
  $('#preview-source').textContent = source === 'ai' ? 'AI draft' : 'template draft';
  $('#preview-badge').className = 'badge badge-published';
  $('#preview-badge').textContent = 'Preview';
  $('#preview-frame').innerHTML = `
    <div style="background:${p.paper};color:${p.ink};border-radius:12px;overflow:hidden;border:1px solid ${p.soft}">
      <div style="padding:32px 24px;background:${p.surface}">
        <span style="color:${p.accent};font-size:.75rem;letter-spacing:.08em;text-transform:uppercase;font-weight:700">${escapeHtml(draft.hero?.eyebrow || '')}</span>
        <h2 style="font-family:var(--font-display);font-size:clamp(1.5rem,3vw,2.3rem);margin:10px 0;color:${p.ink}">${escapeHtml(draft.hero?.title || '')}</h2>
        <p style="color:${p.muted};margin:0 0 16px">${escapeHtml(draft.hero?.subtitle || '')}</p>
        <span class="btn btn-sm" style="background:${p.accent};color:${p.paper};pointer-events:none">${escapeHtml(draft.hero?.cta || 'Shop now')}</span>
      </div>
      <div style="padding:24px;background:${p.paper}">
        <h3 style="font-family:var(--font-display);color:${p.ink};margin:0 0 6px">${escapeHtml(draft.featured?.title || '')}</h3>
        <p style="color:${p.muted};font-size:.9rem">${escapeHtml(draft.featured?.blurb || '')}</p>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:14px 0">
          ${[1, 2, 3].map(() => `<span style="aspect-ratio:1;border-radius:6px;background:${p.soft};border:1px dashed ${p.ink}22"></span>`).join('')}
        </div>
        <h3 style="font-family:var(--font-display);color:${p.ink};margin:16px 0 6px">${escapeHtml(draft.about?.title || '')}</h3>
        <p style="color:${p.muted};font-size:.9rem">${escapeHtml(draft.about?.body || '')}</p>
        <p style="color:${p.muted};font-size:.8rem;border-top:1px solid ${p.soft};padding-top:10px">${escapeHtml(draft.contact?.blurb || '')}</p>
      </div>
    </div>
    <details style="margin-top:12px"><summary class="small muted">Social captions</summary>
      <ul class="small">${(draft.captions || []).map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul>
    </details>`;
}

async function publish() {
  if (!sessionId) return;
  const btn = $('#publish-btn');
  setBusy(btn, true, 'Publishing…');
  try {
    await api('/api/ai-studio?action=publish', { method: 'POST', body: { session_id: sessionId } });
    toast('Published. Open your store to see it.', 'success');
    setTimeout(() => { location.href = 'vendor-storefront.html'; }, 900);
  } catch (err) {
    toast(err.message, 'error');
    setBusy(btn, false);
    btn.textContent = 'Publish to my store';
  }
}

async function loadHistory() {
  const { data } = await supabase.from('ai_sessions')
    .select('id, prompt, template, status, created_at')
    .order('created_at', { ascending: false }).limit(6);
  $('#studio-history').innerHTML = !data?.length
    ? 'No drafts yet.'
    : `<ul style="list-style:none;padding:0;margin:0">${data.map((s) => `
        <li style="padding:8px 0;border-bottom:1px solid var(--line)">
          <button class="btn btn-sm btn-ghost" data-load="${s.id}" style="text-align:left;white-space:normal">
            <span>${escapeHtml(s.prompt.slice(0, 70))}${s.prompt.length > 70 ? '…' : ''}</span>
            <span class="tiny muted">${escapeHtml(s.template || '')} · ${formatDate(s.created_at, true)}</span>
          </button>
        </li>`).join('')}</ul>`;
  document.querySelectorAll('[data-load]').forEach((b) => b.addEventListener('click', async () => {
    const { data: session } = await supabase.from('ai_sessions').select('draft').eq('id', b.dataset.load).maybeSingle();
    if (!session?.draft) return;
    sessionId = b.dataset.load;
    renderDraft(session.draft, session.draft.source || 'template');
    $('#publish-btn').disabled = false;
    $('#regenerate-btn').disabled = false;
  }));
}
