import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { holdsKey, isKey, listingFor, openKey, passIsGood, readPass, requestsFor, sealKey } from '../api/_lib/bizledger.js';

const line = { product_id: 'p1', title_snapshot: 'Ankara bag', quantity: 2, unit_price_kobo: 750000, line_total_kobo: 1500000, commission_kobo: 150000 };
const order = { order_number: 'JV-1', payment_method: 'vendor_direct', total_kobo: 1600000, delivery_kobo: 150000, discount_kobo: 50000, refunded_kobo: null };
const at = '2027-01-01T10:00:00Z';
const ask = (event, o = {}, extra = {}) => requestsFor({ event, created_at: at }, { order: { ...order, ...o }, lines: [line], allLinesKobo: 1500000, charge: { status: 'due' }, ...extra });
const paths = (r) => r.map(([p, b]) => `${p} ${b.external_id}`);

test('a direct payment is the whole total, with commission as a cost', () => {
  const [[, sale], [path, cost]] = ask('paid');
  const gross = sale.items.reduce((n, i) => n + i.qty * i.unit_price, 0) - sale.discount;
  assert.equal(gross, 16000);
  assert.equal(sale.paid, 16000);
  assert.equal(path, 'expenses');
  assert.equal(cost.amount, 1500);
});

test('a sale names its product, and a cost says what it was for', () => {
  const [[, sale], [, cost]] = ask('paid');
  assert.equal(sale.items[0].source_id, 'p1');
  assert.equal(sale.items[1].source_id, undefined);
  assert.equal(cost.description, 'JOVAN commission: Ankara bag × 2');
});

test('a listing is sent as the seller wrote it', () => {
  process.env.JOVAN_SITE_URL = 'https://shop.test/';
  const product = { title: 'Ankara bag', kind: 'product', status: 'active', price_kobo: 750050, compare_at_kobo: 900000, stock: 4, description: 'Hand made', images: ['assets/a.webp'], custom_category: null, categories: { name: 'Bags' } };
  const q = { product_id: 'p1', version: 7 };
  assert.deepEqual(listingFor(q, product), { id: 'p1', version: 7, listed: true, name: 'Ankara bag', type: 'product', price: 7500.5, old_price: 9000, stock: 4, description: 'Hand made', category: 'Bags', image: 'https://shop.test/assets/a.webp' });
  assert.equal(listingFor(q, { ...product, status: 'draft' }).listed, false);
  assert.equal(listingFor(q, { ...product, kind: 'service' }).stock, null);
  assert.deepEqual(listingFor(q, undefined), { id: 'p1', version: 7, deleted: true });
});

test('only a fresh pass signed with the shared secret opens the store', () => {
  const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
  const make = (secret, exp) => { const b = `3f0f0a52-6f0e-4c39-9a53-0c5f0f3c8c11.${exp}.${'a'.repeat(32)}`; return `${b}.${sha(secret + sha(secret + b))}`; };
  const now = 1800000000;
  assert.ok(passIsGood(readPass(make('right', now + 60)), 'right', now));
  assert.ok(!passIsGood(readPass(make('wrong', now + 60)), 'right', now));
  assert.ok(!passIsGood(readPass(make('right', now - 1)), 'right', now));
  assert.ok(!passIsGood(readPass(make('right', now + 9999)), 'right', now));
  assert.equal(readPass('nonsense'), null);
  assert.equal(readPass(undefined), null);
});

test('only the seller pages can be framed, and only by BizLedger', () => {
  const rules = JSON.parse(fs.readFileSync('vercel.json', 'utf8')).headers;
  const headersOf = (path) => rules.filter((r) => new RegExp(`^${r.source}$`).test(path)).flatMap((r) => r.headers);
  const csps = (path) => headersOf(path).filter((h) => h.key === 'Content-Security-Policy').map((h) => /frame-ancestors ([^;]*)/.exec(h.value)[1]);
  const denied = (path) => headersOf(path).some((h) => h.key === 'X-Frame-Options');
  for (const p of ['/vendor-orders.html', '/vendor-payouts.html', '/ai-studio.html', '/bizledger.html']) { assert.deepEqual(csps(p), ['https://jdashboardy.vercel.app'], p); assert.ok(!denied(p), p); }
  for (const p of ['/', '/auth.html', '/admin.html', '/checkout.html', '/vendor-agreement.html', '/api/vendor', '/x/vendor-orders.html', '/vendor-orders.html.x']) { assert.deepEqual(csps(p), ["'none'"], p); assert.ok(denied(p), p); }
});

test('money paid through JOVAN leaves out delivery and discounts', () => {
  const [[, sale]] = ask('paid', { payment_method: 'paystack' });
  assert.equal(sale.paid, 15000);
  assert.equal(sale.discount, 0);
  assert.equal(sale.items.length, 1);
});

test('no buyer details are sent', () => {
  const sent = JSON.stringify(ask('paid', { customer_name: 'Chi Obi', customer_phone: '0800', customer_email: 'chi@example.com' }));
  assert.doesNotMatch(sent, /Chi|0800|example/);
});

test('a full refund cancels the sale, and only commission that is not owed', () => {
  assert.deepEqual(paths(ask('refunded')), ['cancel-sale jovan:JV-1', 'cancel-expense jovan:JV-1:commission']);
  assert.deepEqual(paths(ask('refunded', {}, { charge: { status: 'paid' } })), ['cancel-sale jovan:JV-1']);
});

test('a part refund keeps the sale and records the money sent back', () => {
  const r = ask('refunded', { refunded_kobo: 400000 }, { charge: { status: 'waived' } });
  assert.deepEqual(paths(r), ['expenses jovan:JV-1:refund', 'cancel-expense jovan:JV-1:commission']);
  assert.equal(r[0][1].amount, 4000);
});

test('a part refund of a shared order is split by each store\'s items', () => {
  const r = ask('refunded', { payment_method: 'paystack', total_kobo: 3000000, refunded_kobo: 1000000 }, { allLinesKobo: 3000000 });
  assert.equal(r[0][1].amount, 5000);
});

test('the key is unreadable without the server secret', () => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'one';
  const key = 'bl_' + 'a'.repeat(32);
  const sealed = sealKey(key);
  assert.ok(isKey(key) && !isKey('sk_live_1'));
  assert.ok(!sealed.includes(key));
  assert.equal(openKey(sealed), key);
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'two';
  assert.throws(() => openKey(sealed));
});

test('a store vouches only for the key it holds', () => {
  const hash = (k) => crypto.createHash('sha256').update(k).digest('hex');
  const key = 'bl_' + 'k'.repeat(32);
  assert.ok(holdsKey(sealKey(key), hash(key)));
  assert.ok(!holdsKey(sealKey(key), hash('bl_' + 'x'.repeat(32))));
  for (const odd of [undefined, '', 'abc', key]) assert.ok(!holdsKey(sealKey(key), odd));
});
