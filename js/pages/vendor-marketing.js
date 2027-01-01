import { supabase } from '../supabase.js';
import { ask, $, escapeHtml, formatDate, setBusy, toast, emptyState } from '../ui.js';
import { formatNaira, parseNairaInput } from '../money.js';
import { vendorContext } from './vendor-common.js';
import { mountMarketingTools } from '../member-tools.js';

const ctx = await vendorContext();

async function init() {
  if (ctx.demo) {
    $('#main').innerHTML = '<div class="card" style="max-width:560px"><h2 class="mt-0">Marketing needs your real store</h2><p class="muted">Demo mode cannot save discount codes. Exit demo to use it.</p><a class="btn btn-secondary" href="vendor-dashboard.html?demo=1">Back to the demo dashboard</a></div>';
    return;
  }
  $('#discount-form').addEventListener('submit', create);
  await load();
  await mountMarketingTools($('#member-tools'), ctx.vendor);
}

async function load() {
  const { data, error } = await supabase.from('discount_codes')
    .select('*').eq('vendor_id', ctx.vendor.id).order('created_at', { ascending: false });
  if (error) return toast(error.message, 'error');
  $('#discounts-list').innerHTML = !data?.length
    ? emptyState('No discount codes yet.', 'Create one on the left. Customers type it at checkout.')
    : `<div class="table-wrap"><table class="data">
        <thead><tr><th>Code</th><th>Discount</th><th class="num">Uses</th><th>Ends</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${data.map((d) => `<tr>
          <td><strong>${escapeHtml(d.code)}</strong></td>
          <td>${d.kind === 'percent' ? `${d.value}%` : formatNaira(d.value)}</td>
          <td class="num">${d.uses}${d.max_uses ? ` / ${d.max_uses}` : ''}</td>
          <td>${d.ends_at ? formatDate(d.ends_at) : '—'}</td>
          <td><span class="badge ${d.active ? 'badge-paid' : 'badge-failed'}">${d.active ? 'Active' : 'Off'}</span></td>
          <td class="table-actions">
            <button class="btn btn-sm btn-secondary" data-toggle="${d.code}">${d.active ? 'Turn off' : 'Turn on'}</button>
            <button class="btn btn-sm btn-danger" data-delete="${d.code}">Delete</button>
          </td></tr>`).join('')}</tbody></table></div>`;

  document.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', async () => {
    const row = data.find((d) => d.code === b.dataset.toggle);
    const { error: e2 } = await supabase.from('discount_codes').update({ active: !row.active }).eq('code', row.code);
    if (e2) return toast(e2.message, 'error');
    await load();
  }));
  document.querySelectorAll('[data-delete]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await ask(`Delete code ${b.dataset.delete}?`, 'Delete'))) return;
    const { error: e2 } = await supabase.from('discount_codes').delete().eq('code', b.dataset.delete);
    if (e2) return toast(e2.message, 'error');
    toast('Code deleted.', 'success');
    await load();
  }));
}

async function create(e) {
  e.preventDefault();
  const btn = $('#dc-save');
  const kind = $('#dc-kind').value;
  const raw = $('#dc-value').value;
  const value = kind === 'percent' ? Number(raw) : parseNairaInput(raw);
  if (kind === 'percent' && (!Number.isInteger(value) || value < 1 || value > 90)) return toast('Percent must be 1-90.', 'error');
  if (kind === 'fixed' && (!value || value < 100)) return toast('Enter an amount of at least ₦1.', 'error');

  setBusy(btn, true, 'Saving…');
  const { error } = await supabase.from('discount_codes').insert({
    code: $('#dc-code').value.trim().toUpperCase(),
    kind, value,
    vendor_id: ctx.vendor.id,
    max_uses: $('#dc-max').value ? Number($('#dc-max').value) : null,
    ends_at: $('#dc-ends').value ? new Date($('#dc-ends').value + 'T23:59:59').toISOString() : null
  });
  setBusy(btn, false);
  btn.textContent = 'Create code';
  if (error) return toast(error.code === '23505' ? 'That code already exists.' : error.message, 'error');
  e.target.reset();
  toast('Discount code created.', 'success');
  await load();
}

// Last, so everything above exists before the page starts.
if (ctx?.vendor) init(); else if (ctx) location.replace('vendor-dashboard.html');
