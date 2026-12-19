import { supabase } from '../supabase.js';
import { $, escapeHtml, formatDate, toast, emptyState } from '../ui.js';
import { formatNaira } from '../money.js';
import { vendorContext } from './vendor-common.js';

const ctx = await vendorContext();
let customers = [];

if (ctx?.vendor) init(); else if (ctx) location.replace('vendor-dashboard.html');

async function init() {
  if (ctx.demo) {
    $('#main').innerHTML = '<div class="card" style="max-width:560px"><h2 class="mt-0">Customers needs real order data</h2><p class="muted">Demo mode has no live customers. Exit demo to see your own.</p><a class="btn btn-secondary" href="vendor-dashboard.html?demo=1">Back to the demo dashboard</a></div>';
    return;
  }

  const { data, error } = await supabase.from('order_items')
    .select('order_id, line_total_kobo, created_at, orders(id, customer_name, customer_email, customer_phone, payment_status, created_at)')
    .eq('vendor_id', ctx.vendor.id).order('created_at', { ascending: false }).limit(1000);
  if (error) return toast(error.message, 'error');

  const map = new Map();
  for (const i of data || []) {
    if (i.orders?.payment_status !== 'success') continue;
    const key = i.orders.customer_email || 'unknown';
    const row = map.get(key) || { name: i.orders.customer_name || 'Customer', email: key, phone: i.orders.customer_phone || '', orders: new Set(), spend: 0, last: null };
    row.orders.add(i.order_id);
    row.spend += Number(i.line_total_kobo);
    const d = i.orders.created_at || i.created_at;
    if (!row.last || d > row.last) row.last = d;
    map.set(key, row);
  }
  customers = [...map.values()].sort((a, b) => b.spend - a.spend);
  render();
  $('#customer-search').addEventListener('input', render);
}

function render() {
  const q = $('#customer-search').value.trim().toLowerCase();
  const list = q ? customers.filter((c) => (c.name + ' ' + c.email).toLowerCase().includes(q)) : customers;
  $('#customers-list').innerHTML = !list.length
    ? emptyState('No customers yet.', 'When someone buys from your store they appear here.')
    : `<div class="table-wrap"><table class="data">
        <thead><tr><th>Customer</th><th>Contact</th><th class="num">Orders</th><th class="num">Spent</th><th>Last order</th></tr></thead>
        <tbody>${list.map((c) => `<tr>
          <td><strong>${escapeHtml(c.name)}</strong></td>
          <td class="small">${escapeHtml(c.email)}${c.phone ? `<br>${escapeHtml(c.phone)}` : ''}</td>
          <td class="num">${c.orders.size}</td>
          <td class="num">${formatNaira(c.spend)}</td>
          <td>${formatDate(c.last)}</td>
        </tr>`).join('')}</tbody></table></div>`;
}
