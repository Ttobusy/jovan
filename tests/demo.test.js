import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemo, buildStore, trafficFor } from '../js/demo-data.js';
import { isDemoAddress, demoHref, blocked } from '../js/demo.js';

const box = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const net = (s) => { const paid = new Set(s.orders.filter((o) => o.payment_status === 'success').map((o) => o.id)); return s.order_items.filter((i) => paid.has(i.order_id)); };

test('the demo opens only on seller pages and the sample store', () => {
  const at = 'https://jovanon.vercel.app/';
  assert.ok(isDemoAddress(`${at}vendor-orders.html?demo=1`));
  for (const p of ['vendor-orders.html', 'checkout.html?demo=1', 'cart.html?demo=1', 'admin.html?demo=1', 'auth.html?demo=1']) assert.equal(isDemoAddress(at + p), false, p);
  assert.equal(demoHref('vendor-payouts.html#commission-due', at), `${at}vendor-payouts.html?demo=1#commission-due`);
  assert.equal(demoHref('index.html', at), null);
  assert.equal(demoHref('https://evil.example/vendor-orders.html', at), null);
  assert.ok(blocked('https://wa.me/2348000000000', at));
  assert.ok(blocked('product.html?id=1', at));
  assert.equal(blocked('auth.html', at), '');
});

test('the sample store sells a lot, adds up, and never owes commission', () => {
  const now = Date.parse('2027-01-01T12:00:00Z'), s = buildStore(now), items = net(s);
  const month = items.filter((i) => Date.parse(i.created_at) > now - 30 * 864e5).reduce((t, i) => t + i.vendor_net_kobo, 0);
  assert.ok(month > 1e9, `${month / 100} naira in the last 30 days`);
  for (const i of s.order_items) assert.equal(i.commission_kobo + i.vendor_net_kobo, i.line_total_kobo);
  for (const o of s.orders) assert.equal(s.order_items.filter((i) => i.order_id === o.id).reduce((t, i) => t + i.line_total_kobo, 0), o.total_kobo);
  assert.ok(s.orders.every((o) => Date.parse(o.created_at) < now));
  assert.ok(s.commission_charges.every((c) => c.status === 'paid'));
  assert.equal(new Set(s.orders.map((o) => o.order_number)).size, s.orders.length);
  assert.deepEqual(buildStore(now), s);
  const t = trafficFor(s, 30, now);
  assert.ok(t.days.reduce((n, d) => n + d.visitors, 0) > s.orders.length);
});

test('changes work, last through a reload, and can be undone', async () => {
  const tab = box(), one = createDemo(tab), db = one.client;
  const { data: [waiting] } = await db.from('orders').select('*').eq('payment_status', 'pending').not('manual_payment_submitted_at', 'is', null);
  await one.api('/api/vendor?action=confirm-transfer', { body: { order_id: waiting.id } });
  const vendor = one.store.vendors[0];
  const add = (title) => db.from('products').insert({ vendor_id: vendor.id, title, slug: 'test-cup', price_kobo: 500000, stock: 3, images: [] });
  assert.equal((await add('Test cup')).error, null);
  assert.equal((await add('Test cup')).error.code, '23505');
  const { data: [cup] } = await db.from('products').select('*').ilike('title', '%test c%');
  await db.from('products').update({ stock: 9 }).eq('id', cup.id);
  await db.from('discount_codes').delete().eq('code', 'GIFT5000');

  const two = createDemo(tab).client;
  assert.equal((await two.from('orders').select('*').eq('id', waiting.id).maybeSingle()).data.payment_status, 'success');
  assert.equal((await two.from('products').select('*').eq('id', cup.id).maybeSingle()).data.stock, 9);
  assert.equal((await two.from('discount_codes').select('*')).data.length, 2);
  createDemo(tab).reset();
  assert.equal((await createDemo(tab).client.from('discount_codes').select('*')).data.length, 3);
});

test('reading works the way the pages ask', async () => {
  const db = createDemo(box()).client;
  const first = await db.from('order_items').select('id', { count: 'exact', head: true }).in('fulfillment_status', ['paid', 'processing']);
  assert.ok(first.count > 0 && first.data === null);
  const { data } = await db.from('order_items').select('*').order('created_at', { ascending: false }).order('id').range(0, 999);
  assert.equal(data.length, 1000);
  assert.ok(data[0].created_at >= data[999].created_at && data[0].orders.customer_name);
  const found = await db.from('orders').select('*').or('customer_name.ilike.%bello%,customer_email.ilike.%bello%').limit(5);
  assert.equal(found.data.length, 5);
});
