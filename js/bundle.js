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
        <a class="btn btn-sm" href="bundle.html">Manage bundle</a>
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
