import { supabase } from '../supabase.js';
import { api } from '../api.js';
import { requireUser } from '../auth.js';
import { ask, $, escapeHtml, formatDate, toast, setBusy } from '../ui.js';
import { formatNaira, parseNairaInput } from '../money.js';
import { getMyBundle, bundleBannerHtml } from '../bundle.js';
import { fetchPaymentDetails } from '../payment-details.js';
import { paySlip, proofField, bindProofField, uploadProof } from '../pay-ui.js';
import { proofCode } from '../proof-code.js';
import { PLANS } from '../plans.js';
import { mountResults } from '../member-tools.js';

const me = await requireUser();
if (me) init(me);

async function init() {
  const [bundle, { data: subs }, { data: setting }] = await Promise.all([
    getMyBundle(),
    supabase.from('subscriptions').select('id, plan, status, amount_kobo, benefits, current_period_end, created_at, submitted_at, submitted_reference, submitted_amount_kobo, payment_code')
      .eq('account_id', me.user.id).order('created_at', { ascending: false }).limit(5),
    supabase.from('platform_settings').select('value').eq('key', 'pricing').maybeSingle()
  ]);
  const pending = (subs || []).find((s) => s.status === 'pending');
  const plans = setting?.value?.plans || {};

  let pendingBlock = '';
  const code = pending ? pending.payment_code || proofCode('bundle', pending.id) : '';
  if (!bundle && pending) {
    const details = await fetchPaymentDetails();
    const sent = pending.submitted_amount_kobo || pending.amount_kobo;
    const message = `Hi JOVAN, I paid for my ${pending.plan} bundle. Code: ${code}. Reference: ${pending.submitted_reference || ''}. Amount: ${formatNaira(sent)}.`;
    pendingBlock = `
      <p>You requested the <strong>${escapeHtml(pending.plan)}</strong> bundle on ${formatDate(pending.created_at)}.</p>
      <div class="pay-now">
        ${paySlip({ title: 'Pay for your bundle', amountKobo: pending.amount_kobo, bank: details.bank_name, number: details.account_number, name: details.account_name, code })}
        ${pending.submitted_at ? `<section class="card">
          <h2>Proof sent ${formatDate(pending.submitted_at, true)}</h2>
          <p>JOVAN checks its account, matches your code, then switches on your benefits.</p>
          ${sent !== pending.amount_kobo ? `<div class="alert alert-warn"><strong>You sent ${formatNaira(sent)} but the bundle costs ${formatNaira(pending.amount_kobo)}.</strong> JOVAN will settle the difference with you before switching it on.</div>` : ''}
          <dl class="facts">
            <div><dt>Bank reference</dt><dd>${escapeHtml(pending.submitted_reference || '')}</dd></div>
            <div><dt>Amount sent</dt><dd>${formatNaira(sent)}</dd></div>
          </dl>
          <div class="cluster">
            <button class="btn btn-sm btn-secondary" type="button" data-copy="${escapeHtml(message)}">Copy message for JOVAN</button>
            <a class="btn btn-sm btn-ghost" href="mailto:orjijenickstar@gmail.com?subject=${encodeURIComponent('Bundle payment ' + code)}&body=${encodeURIComponent(message)}">Email JOVAN</a>
          </div></section>`
        : `<form class="card" id="bundle-pay-form" novalidate>
            <h2>Sent it? Show JOVAN</h2>
            ${proofField('bp-file')}
            <div class="field"><label for="bp-ref">Bank reference or session ID</label><input id="bp-ref" required minlength="3" maxlength="100" autocomplete="off"><span class="hint">It is on the receipt in your bank app.</span></div>
            <div class="field"><label for="bp-amount">Amount you sent (₦)</label><input id="bp-amount" inputmode="decimal" required value="${pending.amount_kobo / 100}"></div>
            <div class="field"><label for="bp-note">Note <span class="muted">optional</span></label><input id="bp-note" maxlength="300"></div>
            <div class="alert alert-danger" id="bp-alert" role="alert" hidden></div>
            <button class="btn btn-block" type="submit" id="bp-submit">Send proof of payment</button>
          </form>`}
      </div>`;
  }

  $('#bundle-current').innerHTML = bundle
    ? `${bundleBannerHtml(bundle)}
       <p class="small muted" style="margin-top:8px">Your account is recognised in your dashboard and your account. <a href="account.html">Open account</a> · <a href="vendor-dashboard.html">Open vendor workspace</a></p>`
    : pendingBlock
      || '<div class="alert">No active bundle. Choose one below - the benefits apply to your whole account as soon as JOVAN confirms payment.</div>';

  const { data: shop } = await supabase.from('vendors').select('id').eq('owner_id', me.user.id).maybeSingle();
  if (bundle && shop) mountResults($('#bundle-results'), bundle, shop).catch((err) => console.warn(err));
  if (!shop && !bundle && !pending) $('#bundle-current').innerHTML = '<div class="alert">Bundles work on a store. <a href="vendor-dashboard.html">Open your store</a> first, then come back.</div>';

  const proof = $('#bundle-pay-form') ? bindProofField('bp-file') : null;
  $('#bundle-pay-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#bp-submit');
    const alertBox = $('#bp-alert');
    alertBox.hidden = true;
    const file = proof.get();
    if (!file || !e.target.reportValidity()) return;
    const amountKobo = parseNairaInput($('#bp-amount').value);
    try {
      if (!amountKobo) throw new Error('Enter the amount you sent, in numbers.');
      setBusy(btn, true, 'Uploading…');
      const proofPath = await uploadProof(me.user.id, file, 'bundle');
      setBusy(btn, true, 'Sending…');
      await api('/api/account?action=submit-bundle-payment', {
        method: 'POST',
        body: { subscription_id: pending.id, reference: $('#bp-ref').value.trim(), note: $('#bp-note').value.trim(), proof_path: proofPath, amount_kobo: amountKobo }
      });
      toast('Proof sent.', 'success');
      await init();
    } catch (err) {
      alertBox.textContent = err.message;
      alertBox.hidden = false;
      setBusy(btn, false);
    }
  });

  $('#bundle-options').innerHTML = ['pro', 'featured'].map((id) => {
    const plan = { ...PLANS[id], ...plans[id] };
    const includes = Array.isArray(plan.includes) ? plan.includes : [];
    const disabled = Boolean(bundle) || Boolean(pending) || !shop;
    return `<section class="card">
      <span class="eyebrow">${id === 'pro' ? 'Best value' : 'Visibility'}</span>
      <h2>${id === 'pro' ? 'Pro' : 'Featured'}</h2>
      <p class="money" style="font-size:1.5rem;margin:4px 0">${formatNaira(plan.price_kobo || 0)}<span class="small muted"> / ${id === 'pro' ? 'month' : '30 days'}</span></p>
      <ul class="small">${includes.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
      <button class="btn btn-block" type="button" data-request="${id}" ${disabled ? 'disabled' : ''}>${bundle ? 'You have an active bundle' : pending ? 'Request pending' : !shop ? 'Open your store first' : 'Request this bundle'}</button>
    </section>`;
  }).join('');

  document.querySelectorAll('[data-request]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await ask(`Request the ${b.dataset.request} bundle? The amount, account and your proof code appear next.`, 'Request'))) return;
    setBusy(b, true, 'Requesting…');
    try {
      await api('/api/account?action=request-bundle', { method: 'POST', body: { plan: b.dataset.request } });
      await init();
      $('#bundle-current').scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch (err) {
      toast(err.message, 'error');
      setBusy(b, false);
      b.textContent = 'Request this bundle';
    }
  }));
}
