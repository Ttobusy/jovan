import { supabase } from '../supabase.js';
import { api } from '../api.js';
import { $, escapeHtml, formatDate, setBusy, statusClass, statusLabel, toast, emptyState } from '../ui.js';
import { formatNaira } from '../money.js';
import { vendorContext } from './vendor-common.js';
import { DEMO_EARNINGS, DEMO_PAYOUTS } from '../demo-data.js';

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
    return;
  }

  const [{ data: earnings }, { data: payouts }, { data: account }] = await Promise.all([
    supabase.from('vendor_earnings').select('*').eq('vendor_id', ctx.vendor.id).maybeSingle(),
    supabase.from('payouts').select('*').eq('vendor_id', ctx.vendor.id).order('created_at', { ascending: false }).limit(50),
    supabase.from('vendor_payout_accounts').select('*').eq('vendor_id', ctx.vendor.id).maybeSingle()
  ]);

  $('#payout-stats').innerHTML = `
    <div class="stat"><span>Unsettled</span><strong>${formatNaira(earnings?.unsettled_kobo || 0)}</strong></div>
    <div class="stat"><span>Lifetime sales</span><strong>${formatNaira(earnings?.lifetime_kobo || 0)}</strong></div>
    <div class="stat"><span>Open items</span><strong>${earnings?.unsettled_items || 0}</strong></div>
    <div class="stat"><span>Settlements</span><strong>${payouts?.length || 0}</strong></div>`;

  if (ctx.vendor.paystack_subaccount_code) {
    $('#payout-account').innerHTML = `
      <span class="eyebrow">Payout account</span>
      <h3>Connected</h3>
      <p class="small">${account ? `${escapeHtml(account.bank_name)} ····${escapeHtml(account.account_last4)} · ${escapeHtml(account.account_name)}` : 'Your Paystack subaccount is connected.'}</p>
      <p><span class="badge badge-paid">Ready for split payments</span></p>
      <p class="small muted">To change bank details, contact support. Bank details are held by Paystack, never stored in full by JOVAN.</p>`;
  } else {
    $('#payout-account').innerHTML = `
      <span class="eyebrow">Payout account</span>
      <h3>Set up your bank account</h3>
      <p class="small muted">You need this before customers can pay online. JOVAN stores only the bank name and last four digits.</p>
      <form id="payout-form">
        <div class="field"><label for="bank">Bank</label><select id="bank" required><option value="">Loading banks…</option></select></div>
        <div class="field"><label for="acct-no">Account number</label><input id="acct-no" inputmode="numeric" pattern="[0-9]{10}" maxlength="10" required placeholder="0123456789"></div>
        <div class="field"><label for="acct-name">Account name</label><input id="acct-name" required maxlength="100" placeholder="Exactly as your bank shows"></div>
        <button class="btn" type="submit" id="save-account">Save payout account</button>
      </form>`;

    let banks = [];
    try { banks = (await api('/api/vendor?action=banks')).banks; } catch (err) { toast(err.message, 'error'); }
    $('#bank').innerHTML = banks.length
      ? banks.map((b) => `<option value="${escapeHtml(b.code)}" data-name="${escapeHtml(b.name)}">${escapeHtml(b.name)}</option>`).join('')
      : '<option value="">No banks available</option>';

    $('#payout-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#save-account');
      setBusy(btn, true, 'Connecting…');
      try {
        await api('/api/vendor?action=create-subaccount', {
          method: 'POST',
          body: {
            bank_code: $('#bank').value,
            bank_name: $('#bank').selectedOptions[0]?.dataset.name || 'Bank',
            account_number: $('#acct-no').value,
            account_name: $('#acct-name').value.trim()
          }
        });
        toast('Payout account connected.', 'success');
        setTimeout(() => location.reload(), 700);
      } catch (err) {
        toast(err.message, 'error');
        setBusy(btn, false);
        btn.textContent = 'Save payout account';
      }
    });
  }

  $('#payouts-list').innerHTML = !payouts?.length
    ? emptyState('No settlements yet.', 'After an order is delivered and the release window passes, your settlement appears here.')
    : `<div class="table-wrap"><table class="data">
        <thead><tr><th>Date</th><th>Status</th><th class="num">Amount</th><th>Transfer code</th></tr></thead>
        <tbody>${payouts.map((p) => `
          <tr><td>${formatDate(p.created_at)}</td>
          <td><span class="badge ${statusClass(p.status)}">${statusLabel(p.status)}</span></td>
          <td class="num">${formatNaira(p.amount_kobo)}</td>
          <td class="small muted">${escapeHtml(p.paystack_transfer_code || '—')}</td></tr>`).join('')}</tbody>
      </table></div>`;
}
