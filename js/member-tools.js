// The working parts behind the Featured and Pro bundles.
import { supabase } from './supabase.js';
import { $, escapeHtml, formatDate, toast } from './ui.js';
import { bars, count, dayKey, kpi, naira, periods, perDay, readAll, startOf, total, visits } from './dash.js';
import { hasBundle, isPro } from './plans.js';

const locked = (title, text, plan) => `<section class="card locked"><div class="biz-head"><h2>${title}</h2><span class="badge badge-featured">${plan}</span></div><p class="small muted">${text}</p><a class="btn btn-sm btn-secondary" href="bundle.html">See bundles</a></section>`;

/** Digits WhatsApp accepts, from however the customer typed a Nigerian number. */
export const waNumber = (raw) => {
  const d = String(raw || '').replace(/\D/g, '').replace(/^00/, '');
  const n = d.startsWith('0') ? `234${d.slice(1)}` : d.length === 10 ? `234${d}` : d;
  return /^\d{11,15}$/.test(n) ? n : '';
};

const ITEM = 'id, order_id, product_id, title_snapshot, quantity, line_total_kobo, commission_kobo, vendor_net_kobo, fulfillment_status, created_at, orders(order_number, customer_name, customer_email, customer_phone, status, payment_status, manual_payment_submitted_at, total_kobo)';
export const storeItems = (vendorId, from) => readAll(() => {
  const q = supabase.from('order_items').select(ITEM).eq('vendor_id', vendorId);
  return (from ? q.gte('created_at', from) : q).order('created_at', { ascending: false }).order('id');
});
const isPaid = (i) => i.orders?.payment_status === 'success';

async function saveTheme(vendor, patch) {
  // Read first, so a change made on another page is not lost.
  const { data } = await supabase.from('vendors').select('theme').eq('id', vendor.id).maybeSingle();
  const theme = { ...(data?.theme || vendor.theme || {}), ...patch };
  const { error } = await supabase.from('vendors').update({ theme }).eq('id', vendor.id);
  if (error) { toast(error.message, 'error'); return false; }
  vendor.theme = theme; return true;
}

/* ── Marketing page: offer bar, pinned products, follow-ups ── */
export async function mountMarketingTools(box, vendor) {
  const offer = vendor.theme?.offer || {}, member = hasBundle(vendor), pro = isPro(vendor);
  box.innerHTML = (member ? `<form class="card" id="offer-form"><div class="biz-head"><h2>Offer bar</h2><span class="badge badge-featured">Featured and Pro</span></div>
      <p class="small muted">Shows across the top of your store until it ends.</p>
      <div class="field"><label for="offer-text">Message</label><input id="offer-text" maxlength="90" value="${escapeHtml(offer.text || '')}" placeholder="Free delivery in Lagos this week"></div>
      <div class="field"><label for="offer-ends">Last day <span class="muted">optional</span></label><input id="offer-ends" type="date" min="${dayKey(Date.now())}" value="${escapeHtml(offer.ends || '')}"></div>
      <div class="cluster"><button class="btn btn-sm" type="submit">Save offer</button><button class="btn btn-sm btn-ghost" type="button" id="offer-clear"${offer.text ? '' : ' hidden'}>Remove</button></div></form>`
    : locked('Offer bar', 'Put a message across the top of your store, like a weekend price or free delivery, with a last day.', 'Featured'))
    + (pro ? '<form class="card" id="pin-form"><div class="biz-head"><h2>Pinned products</h2><span class="badge badge-featured">Pro</span></div><p class="small muted">Choose up to 4 to show first in your store.</p><div id="pin-list" class="pick-list"></div><button class="btn btn-sm" type="submit">Save pins</button></form>'
      : locked('Pinned products', 'Choose up to 4 products that always show first in your store.', 'Pro'))
    + (pro ? '<section class="card span-all" id="follow-ups"><h2>Follow up</h2><p class="small muted">Loading…</p></section>'
      : locked('Follow-up list', 'See who has not paid yet and who has not come back, with a WhatsApp message ready to send.', 'Pro'));

  $('#offer-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('#offer-text').value.trim();
    if (!text) return toast('Write the message first.', 'error');
    if (await saveTheme(vendor, { offer: { text, ends: $('#offer-ends').value || null } })) { $('#offer-clear').hidden = false; toast('Your offer is on your store.', 'success'); }
  });
  $('#offer-clear')?.addEventListener('click', async () => {
    if (await saveTheme(vendor, { offer: null })) { $('#offer-form').reset(); $('#offer-text').value = ''; $('#offer-ends').value = ''; $('#offer-clear').hidden = true; toast('Offer removed.', 'success'); }
  });
  if (!pro) return;

  const products = await readAll(() => supabase.from('products').select('id, title').eq('vendor_id', vendor.id).eq('status', 'active').order('title').order('id'));
  const pins = (vendor.theme?.pins || []).filter((id) => products.some((p) => p.id === id));
  $('#pin-list').innerHTML = products.length ? products.map((p) => `<label class="check"><input type="checkbox" value="${p.id}"${pins.includes(p.id) ? ' checked' : ''}> ${escapeHtml(p.title)}</label>`).join('') : '<p class="small muted">Add products first.</p>';
  $('#pin-form').addEventListener('change', (e) => {
    const on = $('#pin-form').querySelectorAll(':checked');
    if (on.length > 4) { e.target.checked = false; toast('You can pin up to 4 products.', 'error'); }
  });
  $('#pin-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (await saveTheme(vendor, { pins: [...$('#pin-form').querySelectorAll(':checked')].map((x) => x.value) })) toast('Pinned products saved.', 'success');
  });

  const items = await storeItems(vendor.id), orders = [...new Map(items.map((i) => [i.order_id, i])).values()];
  const unpaid = orders.filter((i) => i.orders?.payment_status === 'pending' && !i.orders.manual_payment_submitted_at && i.orders.status !== 'cancelled' && Date.now() - new Date(i.created_at) < 14 * 864e5);
  const last = new Map();
  for (const i of orders.filter(isPaid)) { const k = i.orders.customer_email || i.orders.customer_phone; if (k && !last.has(k)) last.set(k, i); }
  const away = [...last.values()].filter((i) => Date.now() - new Date(i.created_at) > 30 * 864e5);
  const list = (rows, say, empty) => (rows.length ? `<ul class="follow-list">${rows.slice(0, 12).map((i) => {
    const n = waNumber(i.orders.customer_phone), name = i.orders.customer_name || 'Customer';
    return `<li><span><strong>${escapeHtml(name)}</strong><small>${escapeHtml(i.title_snapshot)} · ${formatDate(i.created_at)}</small></span>${n ? `<a class="btn btn-sm btn-secondary" target="_blank" rel="noopener noreferrer" href="https://wa.me/${n}?text=${encodeURIComponent(say(i, name.split(' ')[0]))}">Message</a>` : '<small class="muted">No WhatsApp number</small>'}</li>`;
  }).join('')}</ul>${rows.length > 12 ? `<p class="small muted">And ${count(rows.length - 12)} more. Download your customers from Analytics for the full list.</p>` : ''}` : `<p class="small muted">${empty}</p>`);
  const link = `${location.origin}/s/${vendor.slug}`;
  $('#follow-ups').innerHTML = `<div class="biz-head"><h2>Follow up</h2><span class="badge badge-featured">Pro</span></div><p class="small muted">WhatsApp opens with the message written. You can change it before you send. Do not message anyone who asked you to stop.</p>
    <div class="grid grid-2"><div><h3>Have not paid yet</h3>${list(unpaid, (i, n) => `Hello ${n}, your order ${i.orders.order_number} from ${vendor.name} is waiting for payment. Do you still want it?`, 'Nobody. Every order in the last 14 days is paid or being checked.')}</div>
    <div><h3>Have not come back in 30 days</h3>${list(away, (i, n) => `Hello ${n}, thank you for buying ${i.title_snapshot} from ${vendor.name}. We have new things in the store: ${link}`, 'Nobody yet.')}</div></div>`;
}

/* ── Analytics page: reports and downloads ── */
const HOURS = [['Morning, 5am to 12pm', 5, 12], ['Afternoon, 12pm to 5pm', 12, 17], ['Evening, 5pm to 10pm', 17, 22], ['Night, 10pm to 5am', 22, 29]];
export function salesPatterns(items) {
  const paid = items.filter(isPaid), orders = [...new Map(paid.map((i) => [i.order_id, i])).values()];
  const lagos = (d) => new Date(new Date(d).getTime() + 36e5);
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((name, k) => ({ name, n: orders.filter((i) => lagos(i.created_at).getUTCDay() === k).length }));
  const hours = HOURS.map(([name, a, b]) => ({ name, n: orders.filter((i) => { const h = lagos(i.created_at).getUTCHours(); return (h >= a && h < b) || (h + 24 >= a && h + 24 < b); }).length }));
  const baskets = new Map(), pairs = new Map();
  for (const i of paid) baskets.set(i.order_id, (baskets.get(i.order_id) || new Set()).add(i.title_snapshot));
  for (const b of baskets.values()) { const t = [...b].sort(); for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) { const k = `${t[i]} + ${t[j]}`; pairs.set(k, (pairs.get(k) || 0) + 1); } }
  const top = (l) => l.filter((x) => x.n).sort((a, b) => b.n - a.n);
  return { days: top(days), hours: top(hours), pairs: top([...pairs].map(([name, n]) => ({ name, n }))).slice(0, 5) };
}

/** Spreadsheet cell: quoted, and never read as a formula. */
export const cell = (v) => { const s = String(v ?? ''); return `"${(typeof v === 'string' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
function download(name, head, rows) {
  const url = URL.createObjectURL(new Blob(['\ufeff' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `${name}-${dayKey(Date.now())}.csv` });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function mountReports(box, vendor) {
  if (!isPro(vendor)) {
    box.innerHTML = locked('Sales reports', 'Your best days and hours, items bought together, and items people look at but do not buy.', 'Pro') + locked('Downloads', 'Take your orders and customers with you as a spreadsheet.', 'Pro');
    return;
  }
  const [items, traffic, products] = await Promise.all([storeItems(vendor.id),
    supabase.rpc('vendor_traffic', { p_vendor: vendor.id, p_days: 30 }).then(({ data, error }) => (error ? null : data)),
    readAll(() => supabase.from('products').select('id, title').eq('vendor_id', vendor.id).eq('status', 'active').order('id'))]);
  box.classList.add('is-pairs');
  const r = salesPatterns(items), from = Date.now() - 30 * 864e5;
  const sold = new Set(items.filter((i) => isPaid(i) && new Date(i.created_at) > from).map((i) => i.product_id));
  const looked = (traffic?.products || []).filter((x) => !sold.has(x.id)).map((x) => ({ name: products.find((p) => p.id === x.id)?.title, n: Number(x.views) })).filter((x) => x.name).slice(0, 5);
  const none = 'Not enough paid orders yet.';
  box.innerHTML = `<section class="card"><h2>Best days</h2>${bars(r.days, { empty: none })}</section><section class="card"><h2>Best hours</h2>${bars(r.hours, { empty: none })}</section>
    <section class="card"><h2>Bought together</h2>${bars(r.pairs, { empty: 'No order has had two different items yet.' })}</section>
    <section class="card"><h2>Looked at, not bought</h2><p class="small muted">Views in the last 30 days with no paid order. Check the price, photo or description.</p>${bars(looked, { empty: traffic ? 'Every item people looked at also sold.' : 'Visit counting is not switched on yet.' })}</section>
    <section class="card span-all"><div class="biz-head"><h2>Downloads</h2><div class="cluster"><button class="btn btn-sm" type="button" id="dl-orders">Orders</button><button class="btn btn-sm btn-secondary" type="button" id="dl-customers">Customers</button></div></div><p class="small muted mb-0">Opens in Excel or Google Sheets. Keep customer details private.</p></section>`;
  $('#dl-orders').addEventListener('click', () => download('jovan-orders', ['Order', 'Date', 'Item', 'Quantity', 'Customer', 'Payment', 'Delivery', 'Item total (NGN)', 'Commission (NGN)', 'You made (NGN)'],
    items.map((i) => [i.orders?.order_number || '', dayKey(i.created_at), i.title_snapshot, i.quantity, i.orders?.customer_name || '', i.orders?.payment_status || '', i.fulfillment_status, i.line_total_kobo / 100, i.commission_kobo / 100, i.vendor_net_kobo / 100])));
  $('#dl-customers').addEventListener('click', () => {
    const m = new Map();
    for (const i of items.filter(isPaid)) { const k = i.orders.customer_email || i.orders.customer_phone || i.order_id, c = m.get(k) || { o: i.orders, last: i.created_at, orders: new Set(), spent: 0 }; c.orders.add(i.order_id); c.spent += Number(i.line_total_kobo); m.set(k, c); }
    download('jovan-customers', ['Name', 'Email', 'Phone', 'Orders', 'Spent (NGN)', 'Last bought'], [...m.values()].map((c) => [c.o.customer_name || '', c.o.customer_email || '', c.o.customer_phone ? `${c.o.customer_phone} ` : '', c.orders.size, c.spent / 100, dayKey(c.last)]));
  });
}

/* ── Bundle page: what the bundle did ── */
export async function mountResults(box, bundle, vendor) {
  const days = Math.min(90, Math.max(1, Math.round((new Date(`${dayKey(Date.now())}T12:00Z`) - new Date(`${dayKey(bundle.starts_at)}T12:00Z`)) / 864e5) + 1));
  const p = periods(days);
  const [items, traffic] = await Promise.all([storeItems(vendor.id, startOf(p.before[0])),
    supabase.rpc('vendor_traffic', { p_vendor: vendor.id, p_days: days }).then(({ data, error }) => (error ? null : data))]);
  const paid = items.filter(isPaid), orders = [...new Map(paid.map((i) => [i.order_id, i])).values()], seen = visits(traffic, p), when = (i) => i.created_at;
  const sum = (keys, rows, f) => total(perDay(keys, rows, when, f));
  const card = (label, rows, f, fmt) => { const was = sum(p.before, rows, f); return kpi({ label, value: fmt(sum(p.now, rows, f)), now: sum(p.now, rows, f), before: was || null, line: perDay(p.now, rows, when, f), note: 'Since your bundle started', days }); };
  const jovan = Number((traffic?.sources || []).find((s) => s.name === 'jovan')?.n || 0);
  box.innerHTML = `<section class="card"><div class="biz-head"><h2>Since your bundle started</h2><span class="small muted">${formatDate(bundle.starts_at)} to today, ${days} day${days === 1 ? '' : 's'}</span></div>
    <div class="kpi-grid kpi-grid-4">${kpi({ label: 'Store visitors', value: seen ? count(total(seen.now)) : '—', now: seen ? total(seen.now) : null, before: seen?.before ? total(seen.before) : null, line: seen?.now, note: seen ? 'Since your bundle started' : 'Not counting yet', days })}${kpi({ label: 'Came from JOVAN pages', value: seen ? count(jovan) : '—', note: seen ? 'Home, marketplace and search' : 'Not counting yet', days })}${card('Paid orders', orders, () => 1, count)}${card('You made', paid, (i) => Number(i.vendor_net_kobo), naira)}</div>
    <p class="small muted mb-0">These are your real numbers. Sales also depend on your products, prices and season, so not every change comes from the bundle.</p></section>`;
}
