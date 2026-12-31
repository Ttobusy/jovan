import { supabase } from '../supabase.js';
import { $, escapeHtml, statusClass, statusLabel, toast, emptyState } from '../ui.js';
import { formatNaira } from '../money.js';
import { vendorContext } from './vendor-common.js';
import { mountReports } from '../member-tools.js';
import { DEMO_ORDERS } from '../demo-data.js';

const ctx = await vendorContext();

async function init() {
  let items;
  if (ctx.demo) {
    items = DEMO_ORDERS.map((i) => ({
      ...i,
      commission_kobo: Number(i.line_total_kobo) - Number(i.vendor_net_kobo),
      orders: { ...i.orders, created_at: i.created_at }
    }));
  } else {
    const { data, error } = await supabase.from('order_items')
      .select('title_snapshot, quantity, line_total_kobo, vendor_net_kobo, commission_kobo, fulfillment_status, created_at, orders(status, payment_status, created_at)')
      .eq('vendor_id', ctx.vendor.id).order('created_at', { ascending: false }).limit(1000);
    if (error) return toast(error.message, 'error');
    items = data || [];
  }

  const paid = (items || []).filter((i) => i.orders?.payment_status === 'success');
  const net = paid.reduce((n, i) => n + Number(i.vendor_net_kobo), 0);
  const commission = paid.reduce((n, i) => n + Number(i.commission_kobo), 0);
  const gross = paid.reduce((n, i) => n + Number(i.line_total_kobo), 0);

  $('#analytics-stats').innerHTML = `
    <div class="stat"><span>Net earnings</span><strong>${formatNaira(net)}</strong></div>
    <div class="stat"><span>Gross sales</span><strong>${formatNaira(gross)}</strong></div>
    <div class="stat"><span>Commission paid</span><strong>${formatNaira(commission)}</strong></div>
    <div class="stat"><span>Items sold</span><strong>${paid.reduce((n, i) => n + i.quantity, 0)}</strong></div>`;

  if (!paid.length) {
    $('#month-chart').innerHTML = emptyState('No paid orders yet.', 'Your sales will appear here.');
    $('#top-products').innerHTML = emptyState('Nothing sold yet.', 'Products sold will be ranked here.');
    $('#status-breakdown').innerHTML = '<span class="muted small">No orders yet.</span>';
    return;
  }

  // Last 6 months, oldest first.
  const months = [];
  const now = new Date();
  for (let k = 5; k >= 0; k--) {
    const d = new Date(now.getFullYear(), now.getMonth() - k, 1);
    months.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: d.toLocaleString('en-NG', { month: 'short' }), total: 0 });
  }
  for (const i of paid) {
    const d = new Date(i.orders?.created_at || i.created_at);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const m = months.find((x) => x.key === key);
    if (m) m.total += Number(i.vendor_net_kobo);
  }
  const max = Math.max(...months.map((m) => m.total), 1);
  $('#month-chart').innerHTML = months.map((m) => `
    <div>
      <div class="between small"><span>${m.label}</span><span class="money">${formatNaira(m.total)}</span></div>
      <div style="height:10px;background:var(--surface-2);border-radius:999px;overflow:hidden;margin-top:4px">
        <div style="height:100%;width:${Math.max(2, (m.total / max) * 100)}%;background:var(--terracotta);border-radius:999px"></div>
      </div>
    </div>`).join('');

  const byProduct = {};
  for (const i of paid) byProduct[i.title_snapshot] = (byProduct[i.title_snapshot] || 0) + Number(i.vendor_net_kobo);
  const top = Object.entries(byProduct).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const topMax = Math.max(...top.map((t) => t[1]), 1);
  $('#top-products').innerHTML = top.map(([title, total]) => `
    <div style="padding-block:8px;border-bottom:1px solid var(--line)">
      <div class="between small"><span>${escapeHtml(title)}</span><span class="money">${formatNaira(total)}</span></div>
      <div style="height:6px;background:var(--surface-2);border-radius:999px;overflow:hidden;margin-top:4px">
        <div style="height:100%;width:${(total / topMax) * 100}%;background:var(--gold)"></div>
      </div>
    </div>`).join('');

  const counts = {};
  for (const i of items) counts[i.fulfillment_status] = (counts[i.fulfillment_status] || 0) + 1;
  $('#status-breakdown').innerHTML = Object.entries(counts).map(([s, n]) =>
    `<span class="badge ${statusClass(s)}">${statusLabel(s)}: ${n}</span>`).join(' ');
}

// Last, so everything above exists before the page starts.
if (ctx?.vendor) { init(); mountReports($('#member-tools'), ctx.vendor).catch((err) => { console.warn(err); toast('Reports could not be loaded.', 'error'); }); } else if (ctx) location.replace('vendor-dashboard.html');
