import { supabase } from '../supabase.js';
import { api } from '../api.js';
import { $, escapeHtml, formatDate, setBusy, statusClass, statusLabel, toast, emptyState } from '../ui.js';
import { formatNaira } from '../money.js';
import { vendorContext } from './vendor-common.js';
import { DEMO_EARNINGS, DEMO_PAYOUTS } from '../demo-data.js';
import { fetchPaymentDetails, paymentDetailsHtml } from '../payment-details.js';

const ctx = await vendorContext();
if (ctx?.vendor) init(); else if (ctx) location.replace('vendor-dashboard.html');

async function init() {
  if (ctx.demo) {
    $('#payout-stats').innerHTML = `
      <div class="stat"><span>Unsettled</span><strong>${formatNaira(DEMO_EARNINGS.unsettled_kobo)}</strong></div>
      <div class="stat"><span>Lifetime sales</span><strong>${formatNaira(DEMO_EARNINGS.lifetime_kobo)}</strong></div>
      <div class="stat"><span>Open items</span><strong>${DEMO_EARNINGS.unsettled_items}</strong></div>
      <div class="stat"><span>Settlements</span><strong>${DEMO_PAYOUTS.length}</strong></div>`;
    $('#payout-account').innerHTML = `
      <span class="eyebrow">Payout account</span><h3>Connected</h3>
      <p class="small">GTBank ····4821 · Ada Okafor</p>
      <p><span class="badge badge-paid">Ready for split payments</span></p>
      <p class="small muted">Demo data. In a real workspace, bank details are held by Paystack, never stored in full by JOVAN.</p>`;
    $('#payouts-list').innerHTML = `<div class="table-wrap"><table class="data">
        <thead><tr><th>Date</th><th>Status</th><th class="num">Amount</th><th>Transfer code</th></tr></thead>
        <tbody>${DEMO_PAYOUTS.map((p) => `<tr><td>${formatDate(p.created_at)}</td>
          <td><span class="badge ${statusClass(p.status)}">${statusLabel(p.status)}</span></td>
          <td class="num">${formatNaira(p.amount_kobo)}</td>
          <td class="small muted">${escapeHtml(p.paystack_transfer_code || '—')}</td></tr>`).join('')}</tbody>
      </table></div>`;
    $('#accept-methods').innerHTML = '<span class="eyebrow">Payment methods</span><p class="small muted mb-0">Not editable in demo mode.</p>';
    $('#customer-payment-account').innerHTML = '<span class="eyebrow">Customer payment account</span><p class="small muted mb-0">Not editable in demo mode.</p>';
    $('#commission-due').innerHTML = '<span class="eyebrow">Commission due</span><p class="small muted mb-0">Direct vendor payments create commission charges. None in the demo.</p>';
    return;
  }

  const [{ data: earnings }, { data: payouts }, { data: account }, { data: vpa }, { data: charges }] = await Promise.all([
    supabase.from('vendor_earnings').select('*').eq('vendor_id', ctx.vendor.id).maybeSingle(),
    supabase.from('payouts').select('*').eq('vendor_id', ctx.vendor.id).order('created_at', { ascending: false }).limit(50),
    supabase.from('vendor_payout_accounts').select('*').eq('vendor_id', ctx.vendor.id).maybeSingle(),
    supabase.from('vendor_payment_accounts').select('*').eq('vendor_id', ctx.vendor.id).maybeSingle(),
    supabase.from('commission_charges').select('id, amount_kobo, status, created_at, paid_at, orders(order_number)')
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
  const due = charges.filter((c) => c.status === 'due');
  const total = due.reduce((n, c) => n + Number(c.amount_kobo), 0);
  const details = total > 0 ? await fetchPaymentDetails() : null;

  const table = charges.length ? `<div class="table-wrap" style="margin-top:12px"><table class="data">
      <thead><tr><th>Order</th><th class="num">Commission</th><th>Status</th><th>Your reference</th><th>Date</th></tr></thead>
      <tbody>${charges.map((c) => `<tr>
        <td>${escapeHtml(c.orders?.order_number || '—')}</td>
        <td class="num">${formatNaira(c.amount_kobo)}</td>
        <td><span class="badge ${c.status === 'paid' ? 'badge-paid' : c.status === 'waived' ? 'badge-info' : c.submitted_at ? 'badge-info' : 'badge-pending'}">${c.status === 'due' && c.submitted_at ? 'awaiting JOVAN' : escapeHtml(c.status)}</span></td>
        <td class="small muted">${escapeHtml(c.submitted_reference || '—')}</td>
        <td>${formatDate(c.created_at)}</td></tr>`).join('')}</tbody>
    </table></div>` : '';

  $('#commission-due').innerHTML = `
    <span class="eyebrow">Commission due to JOVAN</span>
    <p class="small muted">When a customer pays you directly, you hold the money, so JOVAN's commission becomes a charge. This account is for commission and bundle payments only - never send customer order money here. <a href="commission-terms.html">Commission payment terms</a>.</p>
    ${total > 0 ? `
      ${paymentDetailsHtml({ ...details, instructions: `Pay exactly ${formatNaira(total)}. Put your store name in the narration. JOVAN confirms it in the admin console.` }, { heading: 'JOVAN commission account', amountKobo: total, money: formatNaira })}
      <form id="commission-form" style="margin-top:12px">
        <fieldset>
          <legend>Charges you are paying</legend>
          ${due.map((c) => `<label class="check" style="margin:6px 0"><input type="checkbox" name="charge" value="${c.id}" checked> ${escapeHtml(c.orders?.order_number || 'Order')} · ${formatNaira(c.amount_kobo)}</label>`).join('')}
        </fieldset>
        <div class="field"><label for="cm-file">Transfer screenshot</label><input id="cm-file" type="file" accept="image/jpeg,image/png,image/webp" required><span class="hint">JPEG, PNG or WebP, max 5MB.</span></div>
        <div class="field"><label for="cm-ref">Transfer reference</label><input id="cm-ref" required maxlength="100" placeholder="Session ID or narration"></div>
        <div class="field"><label for="cm-note">Note <span class="muted">optional</span></label><input id="cm-note" maxlength="300"></div>
        <button class="btn" type="submit" id="cm-submit">I have paid commission</button>
      </form>` : '<p class="small muted">Nothing due.</p>'}
    ${table}`;

  $('#commission-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ids = [...document.querySelectorAll('input[name="charge"]:checked')].map((x) => x.value);
    if (!ids.length) return toast('Select at least one charge.', 'error');
    const file = $('#cm-file').files[0];
    if (!file) return toast('Upload the transfer screenshot.', 'error');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return toast('Use a JPEG, PNG or WebP image.', 'error');
    if (file.size > 5 * 1024 * 1024) return toast('The screenshot must be under 5MB.', 'error');

    const btn = $('#cm-submit');
    setBusy(btn, true, 'Uploading…');
    try {
      const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-50);
      const proofPath = `${ctx.me.user.id}/${crypto.randomUUID()}-commission-${safe}`;
      const { error: upErr } = await supabase.storage.from('payment-proofs').upload(proofPath, file);
      if (upErr) throw upErr;
      setBusy(btn, true, 'Submitting…');
      await api('/api/vendor?action=submit-commission', {
        method: 'POST',
        body: { charge_ids: ids, reference: $('#cm-ref').value.trim(), note: $('#cm-note').value.trim(), proof_path: proofPath }
      });
      toast('Commission payment submitted. JOVAN will confirm it.', 'success');
      setTimeout(() => location.reload(), 800);
    } catch (err) {
      toast(err.message, 'error');
      setBusy(btn, false);
      btn.textContent = 'I have paid commission';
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
