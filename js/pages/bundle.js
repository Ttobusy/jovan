import { supabase } from '../supabase.js';
import { api } from '../api.js';
import { requireUser } from '../auth.js';
import { $, escapeHtml, formatDate, toast, setBusy } from '../ui.js';
import { formatNaira, parseNairaInput } from '../money.js';
import { getMyBundle, bundleBannerHtml } from '../bundle.js';
import { fetchPaymentDetails, paymentDetailsHtml } from '../payment-details.js';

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
  if (!bundle && pending) {
    const details = await fetchPaymentDetails();
    pendingBlock = `
      <div class="alert alert-warn">You requested the <strong>${escapeHtml(pending.plan)}</strong> bundle on ${formatDate(pending.created_at)}. Pay below, then submit your reference so JOVAN can confirm it.</div>
      ${paymentDetailsHtml({
        ...details,
        instructions: `Transfer ${formatNaira(pending.amount_kobo)} and put “JOVAN ${pending.plan} bundle” in the narration. Then submit your reference so JOVAN can confirm it.`
      }, { heading: 'Pay for your bundle', amountKobo: pending.amount_kobo, money: formatNaira })}
      ${pending.submitted_at
        ? (() => {
            const code = pending.payment_code || '';
            const sent = pending.submitted_amount_kobo || pending.amount_kobo;
            const message = `Hi JOVAN, I paid for my ${pending.plan} bundle. Code: ${code}. Reference: ${pending.submitted_reference || ''}. Amount: ${formatNaira(sent)}.`;
            return `<div class="alert alert-success" style="margin-top:8px">Reference submitted: <strong>${escapeHtml(pending.submitted_reference || '')}</strong>.
              ${code ? `<br>Your payment code: <strong>${escapeHtml(code)}</strong>
                <button class="btn btn-sm btn-ghost" type="button" data-copy="${escapeHtml(code)}">Copy</button>
                <div class="cluster" style="margin-top:8px">
                  <button class="btn btn-sm btn-secondary" type="button" data-copy="${escapeHtml(message)}">Copy message for JOVAN</button>
                  <a class="btn btn-sm btn-ghost" href="mailto:orjijenickstar@gmail.com?subject=${encodeURIComponent('Bundle payment ' + code)}&body=${encodeURIComponent(message)}">Email JOVAN</a>
                </div>
                <span class="small">Give this code to JOVAN with your transfer so it can be matched.</span>` : ''}
              ${sent !== pending.amount_kobo ? `<br><strong>You sent ${formatNaira(sent)} but the bundle costs ${formatNaira(pending.amount_kobo)}</strong> - JOVAN will confirm the difference before granting access.` : ''}
              <br>JOVAN will confirm it and switch on your benefits.</div>`;
          })()
        : `<form class="card" id="bundle-pay-form" style="margin-top:8px">
             <h3 class="mt-0">I have paid</h3>
             <div class="field"><label for="bp-file">Transfer screenshot</label><input id="bp-file" type="file" accept="image/jpeg,image/png,image/webp" required><span class="hint">JPEG, PNG or WebP, max 5MB.</span></div>
             <div class="field"><label for="bp-ref">Transfer reference</label><input id="bp-ref" required maxlength="100" placeholder="Session ID or narration"></div>
             <div class="field"><label for="bp-amount">Amount you sent (₦)</label><input id="bp-amount" inputmode="decimal" required value="${(pending.amount_kobo / 100).toFixed(2)}"></div>
             <div class="field"><label for="bp-note">Note <span class="muted">optional</span></label><input id="bp-note" maxlength="300"></div>
             <button class="btn" type="submit" id="bp-submit">Submit payment reference</button>
           </form>`}`;
  }

  $('#bundle-current').innerHTML = bundle
    ? `${bundleBannerHtml(bundle)}
       <p class="small muted" style="margin-top:8px">Your account is recognised in your dashboard and your account. <a href="account.html">Open account</a> · <a href="vendor-dashboard.html">Open vendor workspace</a></p>`
    : pendingBlock
      || '<div class="alert">No active bundle. Choose one below - the benefits apply to your whole account as soon as JOVAN confirms payment.</div>';

  $('#bundle-pay-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#bp-submit');
    const file = $('#bp-file').files[0];
    if (!file) return toast('Upload the transfer screenshot.', 'error');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return toast('Use a JPEG, PNG or WebP image.', 'error');
    if (file.size > 5 * 1024 * 1024) return toast('The screenshot must be under 5MB.', 'error');

    setBusy(btn, true, 'Uploading…');
    try {
      const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-50);
      const proofPath = `${me.user.id}/${crypto.randomUUID()}-bundle-${safe}`;
      const { error: upErr } = await supabase.storage.from('payment-proofs').upload(proofPath, file);
      if (upErr) throw upErr;
      setBusy(btn, true, 'Submitting…');
      const amountKobo = parseNairaInput($('#bp-amount').value);
      if (!amountKobo) throw new Error('Enter the amount you sent.');
      const result = await api('/api/account?action=submit-bundle-payment', {
        method: 'POST',
        body: { subscription_id: pending.id, reference: $('#bp-ref').value.trim(), note: $('#bp-note').value.trim(), proof_path: proofPath, amount_kobo: amountKobo }
      });
      toast(`Submitted. Your payment code is ${result.payment_code}.`, 'success');
      setTimeout(() => location.reload(), 800);
    } catch (err) {
      toast(err.message, 'error');
      setBusy(btn, false);
      btn.textContent = 'Submit payment reference';
    }
  });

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
