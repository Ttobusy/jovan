import { supabase } from '../supabase.js';
import { currentUser } from '../auth.js';
import { $ } from '../ui.js';
import { formatNaira } from '../money.js';

// The payment link is shown ONLY when this vendor actually has commission due.
const me = await currentUser().catch(() => null);
const box = $('#commission-pay');

if (me && supabase) {
  const { data: vendor } = await supabase.from('vendors').select('id').eq('owner_id', me.user.id).maybeSingle();
  if (vendor) {
    const { data: charges } = await supabase.from('commission_charges')
      .select('amount_kobo, submitted_at').eq('vendor_id', vendor.id).eq('status', 'due');
    const total = (charges || []).reduce((n, c) => n + Number(c.amount_kobo), 0);
    if (total > 0) {
      const awaiting = (charges || []).every((c) => c.submitted_at);
      $('#commission-none').hidden = true;
      box.hidden = false;
      box.innerHTML = `
        <div class="alert alert-warn">
          You have <strong>${formatNaira(total)}</strong> commission due on this account.
        </div>
        <div class="cluster" style="margin-bottom:16px">
          <a class="btn" href="vendor-payouts.html#commission-due">Go to the payment page</a>
          <a class="btn btn-secondary" href="vendor-dashboard.html">Back to my dashboard</a>
        </div>
        ${awaiting ? '<p class="small muted">Your payment details were submitted and are awaiting JOVAN confirmation.</p>' : ''}`;
    }
  }
}
