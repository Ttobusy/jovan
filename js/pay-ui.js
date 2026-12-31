// Shared payment screens: the pay slip, the screenshot field, and the upload.
// Used by orders, bundles and store commission so all three behave the same.
import { supabase } from './supabase.js';
import { escapeHtml } from './ui.js';
import { formatNaira } from './money.js';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX = 5 * 1024 * 1024;

/** Links typed by a store are only ever opened when they are real web links. */
export function webLink(url) {
  try { const u = new URL(String(url || '')); return ['https:', 'http:'].includes(u.protocol) ? u.href : ''; } catch { return ''; }
}

const spaced = (n) => { const s = String(n || ''); return s.length === 10 ? s.replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2 $3') : s.replace(/(\d{4})(\d{3})(\d+)/, '$1 $2 $3'); };
const copy = (value, label) => `<button class="slip-copy" type="button" data-copy="${escapeHtml(value)}" aria-label="Copy ${escapeHtml(label)}">Copy</button>`;

/** A transfer laid out as a paper slip: amount, account, proof code. */
export function paySlip({ title, amountKobo, bank, number, name, code, note = '', link = '', linkLabel = '' }) {
  const href = webLink(link);
  return `
    <section class="pay-slip" aria-label="${escapeHtml(title)}">
      <div class="slip-paper">
        <h2 class="slip-title">${escapeHtml(title)}</h2>
        <div class="slip-row slip-amount"><span>Send exactly</span><strong>${formatNaira(amountKobo)}</strong>${copy(String(Number(amountKobo) / 100), 'amount')}</div>
        <div class="slip-rule"></div>
        <div class="slip-row slip-number"><span>Account number</span><strong>${escapeHtml(spaced(number))}</strong>${copy(number, 'account number')}</div>
        <div class="slip-row"><span>Bank</span><strong>${escapeHtml(bank)}</strong></div>
        <div class="slip-row"><span>Account name</span><strong>${escapeHtml(name)}</strong></div>
        ${code ? `<div class="slip-rule"></div>
        <div class="slip-row slip-code"><span>Proof code, for the narration</span><strong>${escapeHtml(code)}</strong>${copy(code, 'proof code')}</div>` : ''}
        ${note ? `<p class="slip-note">${escapeHtml(note)}</p>` : ''}
        ${href ? `<a class="btn btn-secondary btn-sm" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(linkLabel)} ↗</a>` : ''}
      </div>
    </section>`;
}

export function proofField(id, label = 'Payment screenshot') {
  return `
    <div class="field proof-field">
      <label for="${id}">${label}</label>
      <div class="proof-drop" data-proof-drop="${id}">
        <img alt="Your screenshot" hidden>
        <span class="proof-prompt"><strong>Choose or drop your screenshot</strong><span class="hint">JPEG, PNG or WebP. Large photos are made smaller for you.</span></span>
        <input id="${id}" type="file" accept="image/jpeg,image/png,image/webp">
      </div>
      <span class="error-text" id="${id}-error" role="alert" hidden></span>
    </div>`;
}

/** Shows a preview, takes dropped and pasted images. Returns a reader for the chosen file. */
export function bindProofField(id) {
  const input = document.getElementById(id);
  const drop = document.querySelector(`[data-proof-drop="${id}"]`);
  const img = drop.querySelector('img');
  const error = document.getElementById(`${id}-error`);
  let chosen = null;
  const say = (text) => { error.textContent = text; error.hidden = !text; if (text) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); };
  const take = (file) => {
    if (!file) return;
    if (!TYPES.includes(file.type)) { say('Use a JPEG, PNG or WebP image.'); return; }
    chosen = file; say('');
    if (img.src) URL.revokeObjectURL(img.src);
    img.src = URL.createObjectURL(file); img.hidden = false;
    drop.classList.add('has-file');
    drop.querySelector('strong').textContent = 'Change screenshot';
  };
  input.addEventListener('change', () => take(input.files[0]));
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('is-over'); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('is-over'); }));
  drop.addEventListener('drop', (e) => take(e.dataTransfer?.files?.[0]));
  document.addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])][0]; if (f && input.isConnected) take(f); });
  return {
    get() { if (!chosen) { say('Add the screenshot of your transfer.'); input.focus(); } return chosen; }
  };
}

/** Phone screenshots shrink to a readable size, so they upload on slow data. */
async function shrink(file) {
  if (file.size < 400000) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); // screenshots with transparency
    g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', .84));
    return blob && blob.size < file.size ? new File([blob], 'proof.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}

/** Uploads to the private proofs bucket. folder is `${userId}/${orderId}` or `${userId}`. */
export async function uploadProof(folder, file, tag = 'proof') {
  const small = await shrink(file);
  if (small.size > MAX) throw new Error('The screenshot must be under 5MB.');
  const path = `${folder}/${crypto.randomUUID()}-${tag}.${{ 'image/png': 'png', 'image/webp': 'webp' }[small.type] || 'jpg'}`;
  const { error } = await supabase.storage.from('payment-proofs').upload(path, small, { upsert: false, contentType: small.type });
  if (error) throw new Error('The screenshot did not upload. Check your connection and try again.');
  return path;
}

/** Counts down in a bar and in words. onClose runs once when time is up. */
export function runCountdown(el, from, to, onClose) {
  const label = el.querySelector('[data-left]');
  const total = Math.max(1, to - from);
  const tick = () => {
    const ms = to - Date.now();
    if (!el.isConnected) return;
    el.style.setProperty('--left', Math.min(1, Math.max(0, ms / total)));
    if (ms <= 0) { onClose(); return; }
    const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
    label.textContent = h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m ${String(s).padStart(2, '0')}s`;
    setTimeout(tick, 1000 - (Date.now() % 1000));
  };
  tick();
}
