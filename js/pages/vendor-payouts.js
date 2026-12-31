import { supabase } from '../supabase.js';
import { api } from '../api.js';
import { $, escapeHtml, formatDate, setBusy, statusClass, statusLabel, toast, emptyState } from '../ui.js';
import { formatNaira } from '../money.js';
import { vendorContext } from './vendor-common.js';
import { fetchPaymentDetails } from '../payment-details.js';
import { paySlip, proofField, bindProofField, uploadProof } from '../pay-ui.js';
import { proofCode } from '../proof-code.js';

const ctx = await vendorContext();

async function init() {
  const [{ data: earnings }, { data: payouts }, { data: account }, { data: vpa }, { data: charges }] = await Promise.all([
    supabase.from('vendor_earnings').select('*').eq('vendor_id', ctx.vendor.id).maybeSingle(),
    supabase.from('payouts').select('*').eq('vendor_id', ctx.vendor.id).order('created_at', { ascending: false }).limit(50),
    supabase.from('vendor_payout_accounts').select('*').eq('vendor_id', ctx.vendor.id).maybeSingle(),
    supabase.from('vendor_payment_accounts').select('*').eq('vendor_id', ctx.vendor.id).maybeSingle(),
    supabase.from('commission_charges').select('id, amount_kobo, status, created_at, paid_at, submitted_at, submitted_reference, orders(order_number)')
      .eq('vendor_id', ctx.vendor.id).order('created_at', { ascending: false }).limit(100)
  ]);

  const due = (charges || []).filter((c) => c.status === 'due').reduce((n, c) => n + Number(c.amount_kobo), 0);
  $('#payout-stats').innerHTML = `
    <div class="stat"><span>Unsettled</span><strong>${formatNaira(earnings?.unsettled_kobo || 0)}</strong></div>
    <div class="stat"><span>Lifetime sales</span><strong>${formatNaira(earnings?.lifetime_kobo || 0)}</strong></div>
    <div class="stat"><span>Commission due</span><strong>${formatNaira(due)}</strong></div>
    <div class="stat"><span>Settlements</span><strong>${payouts?.length || 0}</strong></div>`;

  renderPayoutAccount(account);
  renderAcceptMethods(ctx.vendor, Boolean(vpa));
  renderCustomerAccount(vpa);
  await renderCharges(charges || []);
  renderSettlements(payouts || []);
}

function renderPayoutAccount(account) {
  const has = Boolean(account);
  $('#payout-account').innerHTML = `
    <span class="eyebrow">Your payout account</span>
    <h3>${has ? 'Bank account on file' : 'Add your bank account'}</h3>
    ${has ? `<p class="small">${escapeHtml(account.bank_name)} ····${escapeHtml(account.account_last4)} · ${escapeHtml(account.account_name)}</p>
      <p><span class="badge badge-paid">Settlements go here</span></p>` : ''}
    <form id="payout-form" style="margin-top:8px">
      <div class="field"><label for="po-bank">Bank name</label><input id="po-bank" required maxlength="60" value="${escapeHtml(account?.bank_name || '')}" placeholder="Opay, GTBank…"></div>
      <div class="field"><label for="po-number">Account number</label><input id="po-number" required pattern="[0-9]{10,11}" maxlength="11" inputmode="numeric" value="${escapeHtml(account?.account_number || '')}"></div>
      <div class="field"><label for="po-name">Account name</label><input id="po-name" required maxlength="100" value="${escapeHtml(account?.account_name || '')}"></div>
      <button class="btn" type="submit" id="save-account">Save payout account</button>
    </form>
    <p class="small muted">JOVAN transfers settlement records to this account and marks them paid in your Payouts table. Bank changes are checked by support.</p>`;

  $('#payout-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const number = $('#po-number').value.trim();
    if (!/^[0-9]{10,11}$/.test(number)) return toast('Enter a 10 or 11-digit account number.', 'error');
    const btn = $('#save-account');
    setBusy(btn, true, 'Saving…');
    const { error } = await supabase.from('vendor_payout_accounts').upsert({
      vendor_id: ctx.vendor.id,
      bank_name: $('#po-bank').value.trim(),
      account_number: number,
      account_last4: number.slice(-4),
      account_name: $('#po-name').value.trim()
    });
    setBusy(btn, false);
    btn.textContent = 'Save payout account';
    toast(error ? error.message : 'Payout account saved.', error ? 'error' : 'success');
    if (!error) setTimeout(() => location.reload(), 700);
  });
}

function renderAcceptMethods(vendor, hasTransferDetails) {
  const hasSub = Boolean(vendor.paystack_subaccount_code);
  $('#accept-methods').innerHTML = `
    <span class="eyebrow">Payment methods</span>
    <h3>What customers can use at your checkout</h3>
    <form id="accept-form">
      <label class="check" style="margin:10px 0"><input type="checkbox" id="accept-card" ${vendor.accept_card !== false ? 'checked' : ''} ${hasSub ? '' : 'disabled'}>
        Card payments (Paystack) ${hasSub ? '' : '<span class="muted small">- connect a payout account first</span>'}</label>
      <label class="check" style="margin:10px 0"><input type="checkbox" id="accept-transfer" ${vendor.accept_transfer !== false ? 'checked' : ''}>
        Direct bank transfer to my account ${hasTransferDetails ? '' : '<span class="muted small">- add your payment account below</span>'}</label>
      <p class="tiny muted">Card needs a connected payout account. Direct transfer needs your customer payment account details below.</p>
      <button class="btn" type="submit" id="accept-save">Save payment methods</button>
    </form>`;

  $('#accept-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#accept-save');
    setBusy(btn, true, 'Saving…');
    const { error } = await supabase.from('vendors').update({
      accept_card: hasSub && $('#accept-card').checked,
      accept_transfer: $('#accept-transfer').checked
    }).eq('id', ctx.vendor.id);
    setBusy(btn, false);
    btn.textContent = 'Save payment methods';
    toast(error ? error.message : 'Payment methods saved.', error ? 'error' : 'success');
  });
}

function renderCustomerAccount(vpa) {
  $('#customer-payment-account').innerHTML = `
    <span class="eyebrow">Customer payment account (direct payment)</span>
    <h3>Where customers send money when they pay you directly</h3>
    <p class="small muted">Shown to customers at checkout for single-store orders. Only you and signed-in customers can read it. The order keeps a snapshot, so later edits do not change old orders.</p>
    <form id="vpa-form">
      <div class="grid grid-2">
        <div class="field"><label for="vpa-bank">Bank name</label><input id="vpa-bank" required maxlength="60" value="${escapeHtml(vpa?.bank_name || '')}" placeholder="Opay, GTBank…"></div>
        <div class="field"><label for="vpa-number">Account number</label><input id="vpa-number" required pattern="[0-9]{10,11}" maxlength="11" inputmode="numeric" value="${escapeHtml(vpa?.account_number || '')}"><span class="hint">10-digit bank account or 11-digit wallet number.</span></div>
      </div>
      <div class="field"><label for="vpa-name">Account name</label><input id="vpa-name" required maxlength="100" value="${escapeHtml(vpa?.account_name || '')}"></div>
      <div class="grid grid-2">
        <div class="field"><label for="vpa-hold">Payment window (minutes)</label><input id="vpa-hold" type="number" min="5" max="1440" value="${vpa?.hold_minutes ?? 60}"></div>
        <div class="field"><label for="vpa-active">Accepting direct payments</label><select id="vpa-active"><option value="true"${vpa?.active !== false ? ' selected' : ''}>Yes</option><option value="false"${vpa?.active === false ? ' selected' : ''}>No</option></select></div>
      </div>
      <div class="field"><label for="vpa-link">Payment page link <span class="muted">optional</span></label>
        <input id="vpa-link" type="url" maxlength="300" placeholder="https://paystack.shop/pay/your-page" value="${escapeHtml(vpa?.payment_link || '')}">
        <span class="hint">A link customers can pay at (for example a Paystack payment page you created in their dashboard). No API keys needed.</span></div>
      <div class="field"><label for="vpa-instructions">Instructions <span class="muted">optional</span></label><textarea id="vpa-instructions" maxlength="400" style="min-height:70px">${escapeHtml(vpa?.instructions || '')}</textarea></div>
      <button class="btn" type="submit" id="vpa-save">Save payment account</button>
    </form>`;

  $('#vpa-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#vpa-save');
    const num = $('#vpa-number').value.trim();
    if (!/^[0-9]{10,11}$/.test(num)) return toast('Enter a 10 or 11-digit account number.', 'error');
    setBusy(btn, true, 'Saving…');
    const { error } = await supabase.from('vendor_payment_accounts').upsert({
      vendor_id: ctx.vendor.id,
      bank_name: $('#vpa-bank').value.trim(),
      account_number: num,
      account_name: $('#vpa-name').value.trim(),
      instructions: $('#vpa-instructions').value.trim() || null,
      payment_link: $('#vpa-link').value.trim() || null,
      hold_minutes: Number($('#vpa-hold').value) || 60,
      active: $('#vpa-active').value === 'true'
    });
    setBusy(btn, false);
    btn.textContent = 'Save payment account';
    toast(error ? error.message : 'Payment account saved.', error ? 'error' : 'success');
  });
}

async function renderCharges(charges) {
  // Charges already sent with proof wait for JOVAN; they must not be paid twice.
  const due = charges.filter((c) => c.status === 'due' && !c.submitted_at);
  const waiting = charges.filter((c) => c.status === 'due' && c.submitted_at);
  const sum = (list) => list.reduce((n, c) => n + Number(c.amount_kobo), 0);
  const details = due.length ? await fetchPaymentDetails() : null;
  const code = proofCode('commission', ctx.vendor.id);
  const slip = (kobo) => paySlip({ title: 'Pay JOVAN commission', amountKobo: kobo, bank: details.bank_name, number: details.account_number, name: details.account_name, code });

  const table = charges.length ? `<div class="table-wrap" style="margin-top:16px"><table class="data">
      <thead><tr><th>Order</th><th class="num">Commission</th><th>Status</th><th>Your reference</th><th>Date</th></tr></thead>
      <tbody>${charges.map((c) => `<tr>
        <td>${escapeHtml(c.orders?.order_number || '—')}</td>
        <td class="num">${formatNaira(c.amount_kobo)}</td>
        <td><span class="badge ${c.status === 'paid' ? 'badge-paid' : c.status === 'waived' || c.submitted_at ? 'badge-info' : 'badge-pending'}">${c.status === 'due' && c.submitted_at ? 'awaiting JOVAN' : escapeHtml(c.status)}</span></td>
        <td class="small muted">${escapeHtml(c.submitted_reference || '—')}</td>
        <td>${formatDate(c.created_at)}</td></tr>`).join('')}</tbody>
    </table></div>` : '';

  $('#commission-due').innerHTML = `
    <span class="eyebrow">Commission due to JOVAN</span>
    <p class="small muted">When a customer pays you directly, you hold the money, so JOVAN's commission becomes a charge. This account is for commission and bundle payments only - never send customer order money here. <a href="commission-terms.html">Commission payment terms</a>.</p>
    ${waiting.length ? `<div class="alert">${formatNaira(sum(waiting))} is waiting for JOVAN to confirm. Do not pay it again.</div>` : ''}
    ${due.length ? `<div class="pay-now">
      <div id="cm-slip">${slip(sum(due))}</div>
      <form class="card" id="commission-form" novalidate>
        <fieldset><legend>Charges you are paying</legend>
          ${due.map((c) => `<label class="check" style="margin:8px 0"><input type="checkbox" name="charge" value="${c.id}" checked> ${escapeHtml(c.orders?.order_number || 'Order')} · ${formatNaira(c.amount_kobo)}</label>`).join('')}
        </fieldset>
        ${proofField('cm-file')}
        <div class="field"><label for="cm-ref">Bank reference or session ID</label><input id="cm-ref" required minlength="3" maxlength="100" autocomplete="off"><span class="hint">It is on the receipt in your bank app.</span></div>
        <div class="field"><label for="cm-note">Note <span class="muted">optional</span></label><input id="cm-note" maxlength="300"></div>
        <div class="alert alert-danger" id="cm-alert" role="alert" hidden></div>
        <button class="btn btn-block" type="submit" id="cm-submit">Send proof of payment</button>
      </form></div>` : waiting.length ? '' : '<p class="small muted">Nothing due.</p>'}
    ${table}`;

  const form = $('#commission-form');
  if (!form) return;
  const proof = bindProofField('cm-file');
  const picked = () => [...form.querySelectorAll('input[name="charge"]:checked')].map((x) => x.value);
  form.querySelectorAll('input[name="charge"]').forEach((x) => x.addEventListener('change', () => {
    $('#cm-slip').innerHTML = slip(sum(due.filter((c) => picked().includes(c.id)))); // the amount to send follows the ticks
  }));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertBox = $('#cm-alert');
    alertBox.hidden = true;
    const btn = $('#cm-submit');
    const file = proof.get();
    if (!file || !form.reportValidity()) return;
    try {
      if (!picked().length) throw new Error('Tick at least one charge.');
      setBusy(btn, true, 'Uploading…');
      const proofPath = await uploadProof(ctx.me.user.id, file, 'commission');
      setBusy(btn, true, 'Sending…');
      await api('/api/vendor?action=submit-commission', {
        method: 'POST',
        body: { charge_ids: picked(), reference: $('#cm-ref').value.trim(), note: $('#cm-note').value.trim(), proof_path: proofPath }
      });
      toast('Proof sent. JOVAN will confirm it.', 'success');
      setTimeout(() => location.reload(), 800);
    } catch (err) {
      alertBox.textContent = err.message;
      alertBox.hidden = false;
      setBusy(btn, false);
    }
  });
}

function renderSettlements(payouts) {
  $('#payouts-list').innerHTML = !payouts.length
    ? emptyState('No settlements yet.', 'After an order is delivered and the release window passes, your settlement appears here.')
    : `<div class="table-wrap"><table class="data">
        <thead><tr><th>Date</th><th>Status</th><th class="num">Amount</th><th>Transfer code</th></tr></thead>
        <tbody>${payouts.map((p) => `<tr><td>${formatDate(p.created_at)}</td>
          <td><span class="badge ${statusClass(p.status)}">${statusLabel(p.status)}</span></td>
          <td class="num">${formatNaira(p.amount_kobo)}</td>
          <td class="small muted">${escapeHtml(p.paystack_transfer_code || '—')}</td></tr>`).join('')}</tbody>
      </table></div>`;
}

// Last, so everything above exists before the page starts.
if (ctx?.vendor) init(); else if (ctx) location.replace('vendor-dashboard.html');
