import { supabase } from '../supabase.js';
import { api } from '../api.js';
import { signOut } from '../auth.js';
import { $, setBusy, toast } from '../ui.js';
import { vendorContext } from './vendor-common.js';

const ctx = await vendorContext();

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
    if (!confirm('Permanently delete your store?')) return;
    try {
      await api('/api/vendor?action=delete-store', { method: 'POST', body: { confirm: 'DELETE MY STORE' } });
      toast('Your store has been deleted.', 'success');
      setTimeout(() => { location.href = 'account.html'; }, 900);
    } catch (err) { toast(err.message, 'error'); }
  });
}

// Last, so everything above exists before the page starts.
if (ctx?.vendor) init(); else if (ctx) location.replace('vendor-dashboard.html');
