import { supabase } from '../supabase.js';
import { api } from '../api.js';
import { ask, $, escapeHtml, formatDate, statusClass, statusLabel, toast, emptyState } from '../ui.js';
import { formatNaira } from '../money.js';
import { vendorContext, mountStoreSetup } from './vendor-common.js';
import { storeLink, whatsappLink } from '../links.js';
import { ago, bars, chartCard, count, dayKey, deviceName, kpi, naira, named, perDay, periods, rangePicker, readAll, sourceName, todo, total, visits } from '../dash.js';
import { startTour } from '../tour.js';
import { mountBundleBanner } from '../bundle.js';
import { demoOn } from '../demo.js';

const VENDOR_TOUR = [
  { selector: '.sidebar', title: 'Your workspace', body: 'Every tool lives here - Home, Orders, Products, Customers, Payments, Marketing, Analytics and Online store. Settings is pinned at the bottom.' },
  { selector: '[data-search-open]', title: 'Find anything', body: 'Press Ctrl+K (or click here) to search orders, products and customers.' },
  { selector: 'summary[aria-label="Notifications"]', title: 'Notifications', body: 'New orders and confirmed payments land here. The badge counts the unread ones.' },
  { selector: 'summary[aria-label="Store menu"]', title: 'Your store', body: 'Visit your storefront, copy your link, or jump to your account and settings.' },
  { selector: '#stat-grid', title: 'The numbers', body: 'What you made, paid orders, store visitors and how many of them bought, against the days before.' },
  { selector: '#next-steps', title: 'Setup checklist', body: 'Work through it to get your store ready - the meter tracks your progress.' },
  { selector: '.sidebar a[href="vendor-orders.html"]', title: 'Orders', body: 'Paid orders, transfers waiting for confirmation and fulfilment all live here.' },
  { selector: '.sidebar a[href="vendor-products.html"]', title: 'Products', body: 'Add items, images, prices and stock. Reviews sit under it.' },
  { selector: '.sidebar a[href="vendor-payouts.html"]', title: 'Payments', body: 'Your payout account, direct customer payments and the commission you owe JOVAN.' },
  { selector: 'a[href="vendor-settings.html"]', title: 'Settings', body: 'Profile, appearance, and closing your store or account.' }
];

function startVendorTour(me, force = false) {
  return startTour({ id: 'vendor-dashboard', uid: me.user.id, steps: VENDOR_TOUR, force });
}

const PAID = (i) => i.orders?.payment_status === 'success';
const WAITING = (i) => i.orders?.payment_status === 'pending' && i.orders?.manual_payment_submitted_at && i.orders?.status !== 'cancelled';
const LOW = 3;
let days = 30;

function bindRange(load) {
  const spot = document.querySelector('[data-range]');
  const draw = () => {
    spot.innerHTML = rangePicker(days);
    spot.querySelectorAll('[data-days]').forEach((b) => b.addEventListener('click', () => { days = Number(b.dataset.days); draw(); spot.querySelector(`[data-days="${days}"]`).focus(); load(); }));
  };
  draw();
}

async function renderDashboard({ me, vendor }) {
  $('#page-title').textContent = vendor.name;
  $('#head-actions').innerHTML = `<span data-range></span>
    ${vendor.status === 'published'
      ? `<a class="btn btn-secondary btn-sm" href="store.html?slug=${encodeURIComponent(vendor.slug)}" target="_blank" rel="noopener">View store ↗</a>`
      : `<button class="btn btn-sm" id="publish-store" type="button">Publish store</button>`}
    <a class="btn btn-secondary btn-sm" href="vendor-products.html">Add product</a>
    <a class="btn btn-secondary btn-sm" href="vendor-marketing.html">Promo codes</a>`;

  $('#publish-store')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const { error } = await supabase.from('vendors').update({ status: 'published' }).eq('id', vendor.id);
    if (error) { btn.disabled = false; toast(error.message, 'error'); return; }
    toast('Your store is live.', 'success');
    setTimeout(() => location.reload(), 600);
  });

  api('/api/vendor?action=bizledger-sync', { method: 'POST' }).catch(() => { /* goes later */ });
  let run = 0;
  const load = async () => {
    const mine = ++run, p = periods(days);
    try {
      const [items, products, { data: charges }, { data: account }, traffic] = await Promise.all([
        readAll(() => supabase.from('order_items')
          .select('id, order_id, product_id, title_snapshot, quantity, line_total_kobo, commission_kobo, vendor_net_kobo, fulfillment_status, created_at, orders(order_number, customer_name, customer_email, status, payment_status, manual_payment_submitted_at)')
          .eq('vendor_id', vendor.id).order('created_at', { ascending: false }).order('id')),
        readAll(() => supabase.from('products').select('id, title, stock, status, kind').eq('vendor_id', vendor.id).order('id')),
        supabase.from('commission_charges').select('amount_kobo, submitted_at, status').eq('vendor_id', vendor.id).eq('status', 'due'),
        supabase.from('vendor_payment_accounts').select('vendor_id').eq('vendor_id', vendor.id).maybeSingle(),
        supabase.rpc('vendor_traffic', { p_vendor: vendor.id, p_days: days }).then(({ data, error }) => (error ? null : data))
      ]);
      if (mine !== run) return; // a newer period was picked
      $('#vendor-overview').hidden = false;
      paint({ vendor, items, products, traffic, payable: Boolean(account),
        due: total((charges || []).map((c) => Number(c.amount_kobo))), unsubmitted: (charges || []).filter((c) => !c.submitted_at).length });
      return { products, charges };
    } catch (err) {
      console.warn(err);
      if (mine === run) toast('Your numbers could not be loaded. Check your connection and refresh.', 'error');
    }
  };
  bindRange(load);
  const first = await load();
  $('#vendor-overview').hidden = false;
  setInterval(() => { if (!document.hidden && !document.querySelector('dialog[open]')) load(); }, 60000);

  const charges = first?.charges || [];
  const dueTotal = total(charges.map((c) => Number(c.amount_kobo)));
  if (dueTotal > 0) {
    if (charges.some((c) => !c.submitted_at)) {
      $('#commission-lock-amount').textContent = formatNaira(dueTotal);
      const lock = $('#commission-lock');
      lock.showModal();
      lock.addEventListener('cancel', (e) => e.preventDefault());
    } else {
      $('#bundle-banner')?.insertAdjacentHTML('afterend',
        '<div class="alert alert-warn" style="margin-bottom:16px">Commission payment submitted - awaiting JOVAN confirmation.</div>');
    }
  }

  $('#store-status-card').innerHTML = `
    <h2>Store status</h2>
    <p><span class="badge ${statusClass(vendor.status)}">${statusLabel(vendor.status)}</span>
      <span class="badge badge-info">${escapeHtml(vendor.plan)} plan</span></p>
    <p class="muted small">${escapeHtml(vendor.tagline || 'Add a tagline so customers know what you sell.')}</p>
    <a class="btn btn-secondary btn-sm" href="vendor-storefront.html">Edit storefront</a>`;

  const steps = [
    [Boolean(vendor.tagline), 'Add a tagline and store story', 'vendor-storefront.html'],
    [Boolean(vendor.logo_url), 'Upload a logo', 'vendor-storefront.html'],
    [(first?.products?.length || 0) > 0, 'Add your first product', 'vendor-products.html'],
    [Boolean(vendor.paystack_subaccount_code), 'Set your payout account', 'vendor-payouts.html'],
    [vendor.status === 'published', 'Publish your store', 'vendor-storefront.html'],
    ...(demoOn ? [] : [[false, 'Try AI Studio for a fresh storefront', 'ai-studio.html']])
  ];
  const doneCount = steps.filter(([done]) => done).length, share = Math.round((doneCount / steps.length) * 100);
  $('#next-steps').innerHTML = `
    <div class="biz-head"><h2>Next steps</h2><span class="small muted">${doneCount} of ${steps.length} complete</span></div>
    <div class="meter" role="progressbar" aria-label="Store setup" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${share}"><i style="width:${share}%"></i></div>
    <ul class="setup-steps">${steps.map(([done, label, href]) => `<li${done ? ' class="is-done"' : ''}><b aria-hidden="true">${done ? '✓' : '○'}</b>${done ? `<span>${escapeHtml(label)}</span>` : `<a href="${href}">${escapeHtml(label)}</a>`}</li>`).join('')}</ul>
    <button class="btn btn-sm btn-secondary" type="button" data-tour-start>Take the tour</button>`;

  bindDangerZone(vendor);
  document.querySelector('[data-tour-start]')?.addEventListener('click', () => startVendorTour(me, true));
  setTimeout(() => startVendorTour(me), 700);
}

/** Draws every number on the page from one set of rows. */
function paint({ vendor, items, products, traffic, due, unsubmitted, payable }) {
  const p = periods(days), from = p.now[0], prev = p.before[0];
  const link = storeLink(vendor.slug);
  const paid = items.filter(PAID), when = (i) => i.created_at;
  const inNow = (i) => dayKey(i.created_at) >= from, inPrev = (i) => { const k = dayKey(i.created_at); return k >= prev && k < from; };
  const now = paid.filter(inNow), then = paid.filter(inPrev);
  const once = (list) => [...new Map(list.map((i) => [i.order_id, i])).values()];
  const made = perDay(p.now, now, when, (i) => Number(i.vendor_net_kobo)), madeBefore = perDay(p.before, then, when, (i) => Number(i.vendor_net_kobo));
  const orders = perDay(p.now, once(now), when, () => 1), ordersBefore = perDay(p.before, once(then), when, () => 1);
  const seen = visits(traffic, p);
  const visitors = seen ? total(seen.now) : 0;
  // Only orders placed after counting began can be set against visitors.
  const counted = seen && traffic.since ? once(now).filter((i) => new Date(i.created_at) >= new Date(traffic.since)).length : 0;
  const nOrders = total(orders), sales = total(now.map((i) => Number(i.line_total_kobo)));
  const comparable = then.length > 0;

  if (!$('#share-bar').childElementCount) {
    $('#share-bar').innerHTML = `<div><span class="small muted">Your store link</span><a class="share-link" href="${escapeHtml(link)}" target="_blank" rel="noopener">${escapeHtml(link.replace(/^https?:\/\//, ''))}</a>${vendor.status !== 'published' ? '<span class="small share-warn">Customers can open it once you publish your store.</span>' : ''}</div>
      <div class="cluster"><button class="btn btn-sm" type="button" id="copy-link">Copy link</button><a class="btn btn-sm btn-secondary" href="${escapeHtml(whatsappLink(vendor.name, vendor.slug))}" target="_blank" rel="noopener">Share on WhatsApp</a>${navigator.share ? '<button class="btn btn-sm btn-secondary" type="button" id="share-link">More</button>' : ''}</div>`;
    $('#copy-link').addEventListener('click', async () => { try { await navigator.clipboard.writeText(link); toast('Store link copied.', 'success'); } catch { window.prompt('Copy your store link:', link); } });
    $('#share-link')?.addEventListener('click', () => navigator.share({ title: vendor.name, url: link }).catch(() => null));
  }

  const off = 'Not counting yet';
  $('#stat-grid').innerHTML =
    kpi({ label: 'You made', value: naira(total(made)), now: total(made), before: comparable ? total(madeBefore) : null, line: made, note: 'After commission', days, href: 'vendor-payouts.html' })
    + kpi({ label: 'Paid orders', value: count(nOrders), now: nOrders, before: comparable ? total(ordersBefore) : null, line: orders, note: `Last ${days} days`, days, href: 'vendor-orders.html' })
    + kpi({ label: 'Store visitors', value: seen ? count(visitors) : '—', now: visitors, before: seen?.before ? total(seen.before) : null, line: seen?.now, note: seen ? `${count(total(seen.views))} page views` : off, days })
    + kpi({ label: 'Visitors who bought', value: seen && visitors ? `${Math.min(100, (counted / visitors) * 100).toFixed(1)}%` : '—', note: seen ? 'Paid orders per 100 visitors' : off, days })
    + kpi({ label: 'Average order', value: naira(nOrders ? Math.round(sales / nOrders / 100) * 100 : 0), note: 'Before commission', days });

  const base = { days: p.now, before: p.before };
  chartCard($('#main-chart'), [
    { id: 'made', label: 'You made', values: made, previous: madeBefore, money: true },
    { id: 'orders', label: 'Paid orders', values: orders, previous: ordersBefore },
    ...(seen ? [{ id: 'visitors', label: 'Visitors', values: seen.now, previous: seen.before }] : [])
  ], base);

  const active = products.filter((x) => x.status === 'active' && x.kind !== 'service');
  const waiting = once(items.filter(WAITING)).length;
  $('#attention').innerHTML = `<h2>Needs you now</h2>` + todo([
    { n: unsubmitted ? true : 0, text: `Pay ${formatNaira(due)} commission`, href: 'vendor-payouts.html#commission-due', urgent: true },
    { n: waiting, text: ['payment to check in your bank', 'payments to check in your bank'], href: 'vendor-orders.html', urgent: true },
    { n: once(paid.filter((i) => ['paid', 'processing'].includes(i.fulfillment_status))).length, text: 'paid and ready to send out', href: 'vendor-orders.html' },
    { n: payable ? 0 : true, text: 'Add the bank account customers pay into', href: 'vendor-payouts.html', urgent: true },
    { n: vendor.status === 'published' ? 0 : true, text: 'Your store is hidden. Publish it', href: 'vendor-storefront.html', urgent: true },
    { n: active.filter((x) => Number(x.stock) < 1).length, text: 'sold out in your store', href: 'vendor-products.html' },
    { n: active.filter((x) => Number(x.stock) > 0 && Number(x.stock) <= LOW).length, text: `running low (${LOW} or fewer left)`, href: 'vendor-products.html' }
  ], 'Nothing is waiting for you.');

  const none = seen ? 'No visits in this period. Share your link to bring people in.' : 'Visit counting is not switched on yet.';
  $('#traffic-sources').innerHTML = `<h2>Where visitors come from</h2>${bars(named(traffic?.sources, sourceName), { share: true, empty: none })}
    ${traffic?.cities?.length ? `<h3>Places</h3>${bars(traffic.cities)}` : ''}`;

  const placed = once(items.filter(inNow).filter((i) => !traffic?.since || new Date(i.created_at) >= new Date(traffic.since))).length;
  $('#journey').innerHTML = `<h2>From visit to sale</h2>${seen ? bars([{ name: 'Visited your store', n: visitors }, { name: 'Looked at a product', n: Number(traffic.looked || 0) }, { name: 'Placed an order', n: placed }, { name: 'Paid', n: counted }], { empty: none }) : `<p class="small muted mb-0">${none}</p>`}
    <dl class="mini"><div><dt>Followers</dt><dd>${traffic ? count(traffic.followers) : '—'}</dd></div><div><dt>Saved your items</dt><dd>${traffic ? count(traffic.saves) : '—'}</dd></div></dl>${traffic?.devices?.length ? `<h3>Devices</h3>${bars(named(traffic.devices, deviceName), { share: true })}` : ''}`;

  const feed = [
    ...(traffic?.recent || []).map((v) => ({ at: v.at, kind: 'view', text: `Someone${v.city ? ` in ${v.city}` : ''} ${v.title ? `looked at ${v.title}` : 'opened your store'}`, sub: `${sourceName(v.source)} · ${deviceName(v.device)}` })),
    ...once(items).slice(0, 12).map((i) => ({ at: i.created_at, kind: 'order', text: `${i.orders?.customer_name || 'A customer'} ordered ${i.title_snapshot}`, sub: `${i.orders?.order_number || ''} · ${statusLabel(i.orders?.payment_status || '')}` }))
  ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 4);
  $('#live-feed').innerHTML = `<div class="biz-head"><h2>Latest activity</h2><span class="small muted">Updates every minute</span></div>${feed.length
    ? `<ul class="feed">${feed.map((f) => `<li class="is-${f.kind}"><span>${escapeHtml(f.text)}</span><small>${escapeHtml(f.sub)} · ${ago(f.at)}</small></li>`).join('')}</ul>`
    : '<p class="small muted mb-0">Visits and orders will appear here as they happen.</p>'}`;

  const views = new Map((traffic?.products || []).map((x) => [x.id, Number(x.views)])), board = new Map();
  for (const x of products) if (views.get(x.id)) board.set(x.id, { title: x.title, views: views.get(x.id), sold: 0, made: 0 });
  for (const i of now) {
    const k = i.product_id || i.title_snapshot, row = board.get(k) || { title: i.title_snapshot, views: views.get(k) || 0, sold: 0, made: 0 };
    row.sold += i.quantity; row.made += Number(i.vendor_net_kobo); board.set(k, row);
  }
  const best = [...board.values()].sort((a, b) => b.made - a.made || b.views - a.views).slice(0, 7);
  $('#best-products').innerHTML = `<div class="biz-head"><h2>Products</h2><a class="small" href="vendor-products.html">All products</a></div>${best.length
    ? `<div class="table-wrap"><table class="data"><thead><tr><th>Product</th><th class="num">Views</th><th class="num">Sold</th><th class="num">You made</th></tr></thead><tbody>${best.map((b) => `<tr><td>${escapeHtml(b.title)}</td><td class="num">${traffic ? count(b.views) : '—'}</td><td class="num">${count(b.sold)}</td><td class="num">${naira(b.made)}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="small muted mb-0">No product was viewed or sold in this period.</p>'}`;

  const commission = total(now.map((i) => Number(i.commission_kobo))), life = total(paid.map((i) => Number(i.vendor_net_kobo)));
  $('#money-split').innerHTML = `<h2>Your money</h2><dl class="ledger">
    <div><dt>Customers paid for items</dt><dd>${naira(sales)}</dd></div>
    <div><dt>JOVAN commission${sales ? ` (${((commission / sales) * 100).toFixed(1)}%)` : ''}</dt><dd>− ${naira(commission)}</dd></div>
    <div class="is-sum"><dt>You made</dt><dd>${naira(sales - commission)}</dd></div>
    <div><dt>Since you opened</dt><dd>${naira(life)}</dd></div>
    <div><dt>Payments still to check</dt><dd>${naira(total(items.filter(WAITING).map((i) => Number(i.vendor_net_kobo))))}</dd></div>
    <div><dt>Commission due now</dt><dd>${formatNaira(due)}</dd></div></dl>`;

  $('#recent-orders').innerHTML = `<div class="biz-head"><h2>Recent orders</h2><a class="small" href="vendor-orders.html">See all orders</a></div>` + (!items.length
    ? emptyState('No orders yet.', 'When a customer buys from you, it appears here.', '<a class="btn btn-sm" href="vendor-products.html">Add a product</a>')
    : `<div class="table-wrap"><table class="data"><thead><tr><th>Order</th><th>Item</th><th>Customer</th><th>Status</th><th class="num">Your share</th><th>Date</th></tr></thead><tbody>${items.slice(0, 7).map((i) => `<tr>
      <td>${escapeHtml(i.orders?.order_number || '—')}</td><td>${escapeHtml(i.title_snapshot)} × ${i.quantity}</td><td>${escapeHtml(i.orders?.customer_name || 'Customer')}</td>
      <td><span class="badge ${WAITING(i) ? 'badge-pending' : statusClass(i.fulfillment_status)}">${WAITING(i) ? 'check payment' : statusLabel(i.fulfillment_status)}</span></td>
      <td class="num">${formatNaira(i.vendor_net_kobo)}</td><td>${formatDate(i.created_at)}</td></tr>`).join('')}</tbody></table></div>`);

  const who = (i) => i.orders?.customer_email || i.orders?.customer_name || i.order_id;
  const spend = new Map();
  for (const i of paid) { const k = who(i), r = spend.get(k) || { name: i.orders?.customer_name || 'Customer', n: 0, orders: new Set(), recent: false }; r.n += Number(i.line_total_kobo); r.orders.add(i.order_id); r.recent ||= inNow(i); spend.set(k, r); }
  const buyers = [...spend.values()], recent = buyers.filter((b) => b.recent);
  $('#customer-card').innerHTML = `<div class="biz-head"><h2>Customers</h2><a class="small" href="vendor-customers.html">See all</a></div>
    <dl class="mini"><div><dt>Bought this period</dt><dd>${count(recent.length)}</dd></div><div><dt>Have come back</dt><dd>${count(buyers.filter((b) => b.orders.size > 1).length)}</dd></div></dl>
    <h3>Top spenders</h3>${bars(buyers.sort((a, b) => b.n - a.n).slice(0, 5).map((b) => ({ name: b.name, n: b.n })), { format: naira, empty: 'Your customers will appear here.' })}`;
}

function bindDangerZone(vendor) {
  const closeCard = $('#close-store')?.closest('.card');
  if (!vendor && closeCard) closeCard.hidden = true;
  $('#close-store')?.addEventListener('click', async () => {
    if (!(await ask('Delete your store? This cannot be undone.', 'Delete store'))) return;
    try {
      await api('/api/vendor?action=delete-store', { method: 'POST', body: { confirm: 'DELETE MY STORE' } });
      toast('Store deleted.', 'success');
      setTimeout(() => { location.href = 'account.html'; }, 800);
    } catch (err) { toast(err.message, 'error'); }
  });

  $('#delete-account')?.addEventListener('click', () => $('#account-dialog').showModal());
  $('#acct-cancel')?.addEventListener('click', () => $('#account-dialog').close());
  $('#account-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = $('#acct-error');
    errBox.hidden = true;
    if ($('#acct-confirm').value.trim() !== 'DELETE MY ACCOUNT') {
      errBox.hidden = false;
      errBox.textContent = 'Type DELETE MY ACCOUNT exactly.';
      return;
    }
    const btn = $('#acct-submit');
    btn.disabled = true;
    btn.textContent = 'Deleting…';
    try {
      await api('/api/account?action=delete-account', {
        method: 'POST',
        body: { confirm: 'DELETE MY ACCOUNT', password: $('#acct-password').value }
      });
      await supabase.auth.signOut();
      location.href = 'index.html?account_deleted=1';
    } catch (err) {
      errBox.hidden = false;
      errBox.textContent = err.message;
      btn.disabled = false;
      btn.textContent = 'Delete my account';
    }
  });
}

// Last, so everything above exists before the page starts.
const ctx = await vendorContext();
if (ctx) {
  mountBundleBanner('#bundle-banner').catch(() => null);
  if (!ctx.vendor) {
    $('#page-title').textContent = 'Open your store';
    await mountStoreSetup($('#store-setup'), ctx.me);
    // Account deletion must be reachable even before a store exists.
    const danger = document.querySelector('#danger-zone-section');
    if (danger) { danger.hidden = false; document.querySelector('.app-main').appendChild(danger); }
    bindDangerZone(null);
    setTimeout(() => startVendorTour(ctx.me), 700);
  } else {
    await renderDashboard(ctx);
  }
}
