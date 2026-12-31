// Account bundles: read the active bundle and render the member greeting.
import { supabase } from './supabase.js';
import { escapeHtml, formatDate } from './ui.js';

export async function getMyBundle() {
  if (!supabase) return null;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  const { data } = await supabase.from('account_bundles')
    .select('id, plan, status, benefits, starts_at, current_period_end, last_reminder_at')
    .eq('account_id', session.user.id).eq('status', 'active')
    .order('current_period_end', { ascending: false }).limit(1).maybeSingle();
  return data;
}

export function bundleBannerHtml(bundle) {
  if (!bundle) return '';
  const end = new Date(bundle.current_period_end);
  const days = Math.max(0, Math.ceil((end.getTime() - Date.now()) / 86400000));
  const benefits = Array.isArray(bundle.benefits) ? bundle.benefits : [];
  const name = bundle.plan === 'pro' ? 'Pro' : 'Featured';
  return `
    <section class="bundle-banner" aria-label="${escapeHtml(name)} bundle">
      <div class="between">
        <div>
          <span class="eyebrow">${escapeHtml(name)} bundle</span>
          <h2 style="margin:2px 0">Welcome back, ${escapeHtml(name)} member.</h2>
          <p class="small muted" style="margin:0">Active until <strong>${formatDate(bundle.current_period_end)}</strong> · ${days} day${days === 1 ? '' : 's'} left</p>
        </div>
        <div class="cluster"><a class="btn btn-sm" href="vendor-marketing.html#member-tools">Use your bundle</a><a class="btn btn-sm btn-secondary" href="bundle.html">See results</a></div>
      </div>
      ${benefits.length ? `<ul class="bundle-benefits">${benefits.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}
      ${days <= 14 ? `<p class="small" style="margin:8px 0 0;color:var(--ochre)">Reminder: your bundle ends on ${formatDate(bundle.current_period_end)}. Renew to keep these benefits.</p>` : ''}
    </section>`;
}

export async function mountBundleBanner(selector) {
  const el = document.querySelector(selector);
  if (!el) return;
  const bundle = await getMyBundle().catch(() => null);
  el.innerHTML = bundleBannerHtml(bundle);
}

export function bundleStatus(bundle) {
  if (!bundle) return '';
  if (bundle.status === 'active' && bundle.current_period_end && new Date(bundle.current_period_end) < new Date()) return 'expired';
  return bundle.status;
}

/** A dismissible welcome popup, once per browser session. */
export async function showBundlePopup() {
  const bundle = await getMyBundle().catch(() => null);
  if (!bundle) return false;
  try {
    if (sessionStorage.getItem('jovan.bundle.popup') === '1') return false;
    sessionStorage.setItem('jovan.bundle.popup', '1');
  } catch { /* storage blocked */ }

  const name = bundle.plan === 'pro' ? 'Pro' : 'Featured';
  const expired = bundleStatus(bundle) === 'expired';
  const benefits = Array.isArray(bundle.benefits) ? bundle.benefits : [];
  const dialog = document.createElement('dialog');
  dialog.className = 'modal bundle-popup';
  dialog.setAttribute('aria-labelledby', 'bundle-popup-title');
  dialog.innerHTML = `
    <div style="text-align:center">
      <span class="eyebrow">${expired ? 'Bundle expired' : `${escapeHtml(name)} member`}</span>
      <h2 id="bundle-popup-title">${expired ? 'Your bundle has expired.' : `Welcome back, ${escapeHtml(name)} member.`}</h2>
      <p class="muted">${expired
        ? `It ended on ${formatDate(bundle.current_period_end)}. Renew to keep your benefits.`
        : `Active until ${formatDate(bundle.current_period_end)}.`}</p>
      ${benefits.length ? `<ul class="bundle-benefits" style="justify-content:center;text-align:left">${benefits.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}
      <div class="cluster" style="justify-content:center;margin-top:16px">
        <a class="btn" href="bundle.html">${expired ? 'Renew my bundle' : 'Manage my bundle'}</a>
        <button class="btn btn-secondary" type="button" data-close>Continue to JOVAN</button>
      </div>
    </div>`;
  document.body.appendChild(dialog);
  dialog.showModal();
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => dialog.remove());
  return true;
}
