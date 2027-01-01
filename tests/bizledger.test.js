import test from 'node:test';
import assert from 'node:assert/strict';
import { isKey, openKey, requestsFor, sealKey } from '../api/_lib/bizledger.js';

const line = { title_snapshot: 'Ankara bag', quantity: 2, unit_price_kobo: 750000, line_total_kobo: 1500000, commission_kobo: 150000 };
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
