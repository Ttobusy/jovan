import { supabase } from '../supabase.js';
import { api } from '../api.js';
import { requireUser } from '../auth.js';
import { $, escapeHtml, formatDate, toast, setBusy } from '../ui.js';
import { formatNaira } from '../money.js';
import { getMyBundle, bundleBannerHtml } from '../bundle.js';

const me = await requireUser();
if (me) init(me);

async function init() {
  const [bundle, { data: subs }, { data: setting }] = await Promise.all([
    getMyBundle(),
    supabase.from('subscriptions').select('id, plan, status, amount_kobo, benefits, current_period_end, created_at')
      .eq('account_id', me.user.id).order('created_at', { ascending: false }).limit(5),
    supabase.from('platform_settings').select('value').eq('key', 'pricing').maybeSingle()
  ]);
  const pending = (subs || []).find((s) => s.status === 'pending');
  const plans = setting?.value?.plans || {};

  $('#bundle-current').innerHTML = bundle
    ? `${bundleBannerHtml(bundle)}
       <p class="small muted" style="margin-top:8px">Your account is recognised in your dashboard and your account. <a href="account.html">Open account</a> · <a href="vendor-dashboard.html">Open vendor workspace</a></p>`
    : pending
      ? `<div class="alert alert-warn">You requested the <strong>${escapeHtml(pending.plan)}</strong> bundle on ${formatDate(pending.created_at)}. JOVAN will confirm your payment and switch on the benefits. Contact support with your payment reference if it has been a while.</div>`
      : '<div class="alert">No active bundle. Choose one below - the benefits apply to your whole account as soon as JOVAN confirms payment.</div>';

  $('#bundle-options').innerHTML = ['pro', 'featured'].map((id) => {
    const plan = plans[id] || {};
    const includes = Array.isArray(plan.includes) ? plan.includes : [];
    const disabled = Boolean(bundle) || Boolean(pending);
    return `<section class="card">
      <span class="eyebrow">${id === 'pro' ? 'Best value' : 'Visibility'}</span>
      <h2>${id === 'pro' ? 'Pro' : 'Featured'}</h2>
      <p class="money" style="font-size:1.5rem;margin:4px 0">${formatNaira(plan.price_kobo || 0)}<span class="small muted"> / ${id === 'pro' ? 'month' : '30 days'}</span></p>
      <ul class="small">${includes.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
      <button class="btn btn-block" type="button" data-request="${id}" ${disabled ? 'disabled' : ''}>${bundle ? 'You have an active bundle' : pending ? 'Request pending' : 'Request this bundle'}</button>
    </section>`;
  }).join('');

  document.querySelectorAll('[data-request]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm(`Request the ${b.dataset.request} bundle? JOVAN will send payment details.`)) return;
    setBusy(b, true, 'Requesting…');
    try {
      await api('/api/account?action=request-bundle', { method: 'POST', body: { plan: b.dataset.request } });
      toast('Request sent. JOVAN will confirm your payment.', 'success');
      setTimeout(() => location.reload(), 800);
    } catch (err) {
      toast(err.message, 'error');
      setBusy(b, false);
      b.textContent = 'Request this bundle';
    }
  }));
}
