// Small DOM + feedback helpers shared by every page.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}

export function formatDate(value, withTime = false) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-NG', withTime
    ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value));
}

/** Asks before something that cannot be undone. Works where window.confirm is blocked. */
export function ask(message, yes = 'Continue') {
  const dialog = document.createElement('dialog');
  dialog.className = 'modal';
  dialog.innerHTML = `<p id="ask-text">${escapeHtml(message)}</p>
    <form method="dialog" class="cluster" style="justify-content:flex-end;margin-top:16px">
      <button class="btn btn-ghost" value="no">Cancel</button><button class="btn btn-danger" value="yes">${escapeHtml(yes)}</button></form>`;
  dialog.setAttribute('aria-labelledby', 'ask-text');
  document.body.appendChild(dialog);
  return new Promise((done) => {
    dialog.addEventListener('close', () => { done(dialog.returnValue === 'yes'); dialog.remove(); });
    dialog.showModal();
  });
}

export function toast(message, kind = '') {
  let root = document.getElementById('toast-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'toast-root';
    root.className = 'toast-root';
    document.body.appendChild(root);
  }
  const el = document.createElement('div');
  el.className = `toast ${kind}`.trim();
  el.setAttribute('role', 'status');
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => el.remove(), 5000);
}

export function setBusy(button, busy, labelWhenBusy = 'Working…') {
  if (!button) return;
  if (busy) {
    if (!button.classList.contains('is-loading')) button.dataset.label = button.textContent;
    button.disabled = true;
    button.classList.add('is-loading');
    button.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${escapeHtml(labelWhenBusy)}</span>`;
  } else {
    button.disabled = false;
    button.classList.remove('is-loading');
    button.textContent = button.dataset.label || 'Done';
  }
}

export function statusClass(status) {
  const map = {
    paid: 'badge-paid', delivered: 'badge-delivered', completed: 'badge-delivered',
    active: 'badge-active', published: 'badge-published', success: 'badge-paid',
    pending: 'badge-pending', pending_payment: 'badge-pending', processing: 'badge-processing',
    shipped: 'badge-info', draft: 'badge-draft', failed: 'badge-failed',
    cancelled: 'badge-cancelled', suspended: 'badge-suspended', refunded: 'badge-cancelled'
  };
  return map[status] || 'badge-info';
}

export function statusLabel(status) {
  return String(status || '').replace(/_/g, ' ');
}

export function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('');
}

export function debounce(fn, wait = 300) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
}

export function emptyState(title, body, actionHtml = '') {
  return `<div class="empty"><strong>${escapeHtml(title)}</strong><p>${escapeHtml(body)}</p>${actionHtml}</div>`;
}
