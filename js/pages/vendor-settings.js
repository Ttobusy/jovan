import { supabase } from '../supabase.js';
import { api } from '../api.js';
import { signOut } from '../auth.js';
import { ask, $, escapeHtml, formatDate, setBusy, toast } from '../ui.js';
import { vendorContext } from './vendor-common.js';

const ctx = await vendorContext();

const BIZLEDGER = 'https://jdashboardy.vercel.app';
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function showBizLedger(s) {
  const card = $('#bizledger');
  card.hidden = !s.available;
  if (!s.available) return;

  const keyForm = (label) => `
    <form id="bl-connect">
      <div class="field"><label for="bl-key">BizLedger key</label>
        <input id="bl-key" required autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="80" placeholder="bl_…" aria-describedby="bl-key-hint">
        <span class="hint" id="bl-key-hint">Only paste a key you made in your own BizLedger. Whoever owns that BizLedger can add records to it and run this store.</span></div>
      <button class="btn" type="submit">${label}</button>
    </form>`;

  if (!s.connected) {
    $('#bl-body').innerHTML = `
      <p class="muted">Your products appear in BizLedger exactly as you list them here, with photo, price and stock. Each paid order is recorded as a sale of that product, with JOVAN's commission as a cost. You can also run this whole store from BizLedger: products, orders, discounts, storefront and payments.</p>
      <ol class="small">
        <li>Open <a href="${BIZLEDGER}/connect" target="_blank" rel="noopener">Connect in BizLedger<span class="sr-only"> (opens in a new tab)</span></a>. It has its own account.</li>
        <li>Make a key named JOVAN and copy it.</li>
        <li>Paste it here.</li>
      </ol>
      ${keyForm('Connect BizLedger')}
      <p class="small muted" style="margin-top:var(--s-4)">You only do this once. Orders are recorded from the day you connect. We send your listings, the items sold, amounts and order number, not your buyers' details.</p>`;
  } else {
    const broken = s.status === 'key_rejected';
    $('#bl-body').innerHTML = `
      <p><span class="badge ${broken ? 'badge-failed' : 'badge-active'}">${broken ? 'Key refused' : 'Connected'}</span> <strong>${escapeHtml(s.business_name)}</strong></p>
      ${broken ? `<div class="alert alert-danger"><p>BizLedger no longer accepts your key. Make a new one in <a href="${BIZLEDGER}/connect" target="_blank" rel="noopener">BizLedger<span class="sr-only"> (opens in a new tab)</span></a> and paste it here. Everything waiting will then be sent.</p></div>${keyForm('Reconnect')}` : ''}
      ${s.products ? `<p>${plural(s.products.sent, 'product')} in BizLedger.${s.products.waiting ? ` ${s.products.waiting} on the way.` : ''}</p>` : ''}
      ${s.products?.failed ? `<div class="alert alert-warn"><p>${plural(s.products.failed, 'product')} could not be sent.</p><ul class="small">${s.products.problems.map((p) => `<li>${escapeHtml(p.title || 'Deleted product')}: ${escapeHtml(p.error || 'Unknown problem')}</li>`).join('')}</ul></div>` : ''}
      ${s.manage ? '<p class="small">You can run this store from BizLedger, under JOVAN store.</p>' : ''}
      <p class="small">${plural(s.sent, 'order update')} sent${s.last_sent_at ? `, last on ${formatDate(s.last_sent_at, true)}` : '. Your next paid order will be the first'}.${s.waiting ? ` ${s.waiting} waiting.` : ''}</p>
      ${s.failed ? `<div class="alert alert-warn"><p>${plural(s.failed, 'update')} could not be recorded.</p><ul class="small">${s.problems.map((p) => `<li>${escapeHtml(p.order_number || 'Order')}${p.event === 'refunded' ? ' refund' : ''}: ${escapeHtml(p.error || 'Unknown problem')}</li>`).join('')}</ul></div>` : ''}
      <div class="cluster">
        ${!broken && !s.manage ? '<button class="btn" type="button" id="bl-manage">Run this store from BizLedger</button>' : ''}
        ${!broken && (s.failed || s.waiting || s.products?.failed || s.products?.waiting) ? '<button class="btn" type="button" id="bl-retry">Send again</button>' : ''}
        <a class="btn btn-secondary" href="${BIZLEDGER}/dashboard" target="_blank" rel="noopener">Open BizLedger<span class="sr-only"> (opens in a new tab)</span></a>
        <button class="btn btn-ghost" type="button" id="bl-off">Disconnect</button>
      </div>`;
  }

  const send = async (button, action, body, done) => {
    setBusy(button, true, action === 'connect' ? 'Checking the key…' : 'Working…');
    try {
      const next = await api(`/api/vendor?action=bizledger-${action}`, { method: 'POST', body });
      showBizLedger(next);
      const message = done(next);
      toast(message, next.failed || next.waiting ? '' : 'success');
    } catch (err) { setBusy(button, false); toast(err.message, 'error'); }
  };
  $('#bl-connect')?.addEventListener('submit', (e) => {
    e.preventDefault();
    send(e.submitter || $('#bl-connect button'), 'connect', { key: $('#bl-key').value.trim() }, (n) => `Connected to ${n.business_name}.`);
  });
  $('#bl-retry')?.addEventListener('click', (e) => send(e.currentTarget, 'retry', {}, (n) => n.failed || n.waiting ? 'Some could not be sent. The reason is shown here.' : 'Everything has been sent.'));
  $('#bl-manage')?.addEventListener('click', (e) => send(e.currentTarget, 'manage', {}, () => 'Done. Open JOVAN store in BizLedger.'));
  $('#bl-off')?.addEventListener('click', async (e) => {
    const button = e.currentTarget;
    if (await ask('Stop sending products and orders to BizLedger? What is already there stays, and you can edit those products in BizLedger. Anything still waiting will not be sent, and this store can no longer be run from BizLedger.', 'Disconnect')) send(button, 'disconnect', {}, () => 'BizLedger disconnected.');
  });
}

async function init() {
  if (ctx.demo) {
    document.querySelector('#main').innerHTML = '<div class="card" style="max-width:560px"><h2 class="mt-0">Settings are not part of the demo</h2><p class="muted">The demo covers the overview, orders, products and payouts. Open those from the sidebar, or exit demo to use your real workspace.</p><a class="btn btn-secondary" href="vendor-dashboard.html?demo=1">Back to the demo dashboard</a></div>';
    return;
  }
  const { me, vendor } = ctx;
  $('#set-email').value = me.user.email || '';
  $('#set-name').value = me.profile?.full_name || '';
  $('#set-phone').value = me.profile?.phone || '';
  $('#plan-name').textContent = `${vendor.plan[0].toUpperCase()}${vendor.plan.slice(1)} plan`;
  $('#plan-note').textContent = vendor.plan === 'pro'
    ? 'AI Studio, advanced analytics and priority support are included.'
    : vendor.plan === 'featured'
      ? 'Your store is featured in the marketplace until the placement ends.'
      : 'No monthly fee. You pay commission on successful sales.';

  api('/api/vendor?action=bizledger-status').then((s) => {
    showBizLedger(s);
    if (location.hash === '#bizledger') $('#bizledger').scrollIntoView({ block: 'start' }); // the card was hidden when the page opened
  }).catch(() => { /* the rest of Settings still works */ });

  const period = new Date().toISOString().slice(0, 8) + '01';
  const { data: usage } = await supabase.from('ai_usage').select('used, limit_count').eq('vendor_id', vendor.id).eq('period', period).maybeSingle();
  $('#ai-credits').textContent = `AI Studio this month: ${usage?.used ?? 0} of ${usage?.limit_count ?? (vendor.plan === 'pro' ? 20 : 5)} drafts used.`;

  $('#profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#save-profile');
    setBusy(btn, true, 'Saving…');
    const { error } = await supabase.from('profiles').update({
      full_name: $('#set-name').value.trim(),
      phone: $('#set-phone').value.trim() || null
    }).eq('id', me.user.id);
    setBusy(btn, false);
    btn.textContent = 'Save details';
    toast(error ? error.message : 'Details saved.', error ? 'error' : 'success');
  });

  $('#reset-password').addEventListener('click', async () => {
    const { error } = await supabase.auth.resetPasswordForEmail(me.user.email, { redirectTo: `${location.origin}/password-reset.html` });
    toast(error ? error.message : 'Reset link sent.', error ? 'error' : 'success');
  });

  $('#sign-out').addEventListener('click', async () => { await signOut(); location.href = 'index.html'; });

  $('#delete-store').addEventListener('click', async () => {
    if ($('#delete-confirm').value.trim() !== 'DELETE MY STORE') return toast('Type DELETE MY STORE to confirm.', 'error');
    if (!(await ask('Permanently delete your store?', 'Delete store'))) return;
    try {
      await api('/api/vendor?action=delete-store', { method: 'POST', body: { confirm: 'DELETE MY STORE' } });
      toast('Your store has been deleted.', 'success');
      setTimeout(() => { location.href = 'account.html'; }, 900);
    } catch (err) { toast(err.message, 'error'); }
  });
}

// Last, so everything above exists before the page starts.
if (ctx?.vendor) init(); else if (ctx) location.replace('vendor-dashboard.html');
