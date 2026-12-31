import test from 'node:test';
import assert from 'node:assert/strict';
import { quoteTotals, discountProblem } from '../api/_lib/quote.js';

const vendors = [{ id: 'v', delivery_fee_kobo: 150000, free_delivery_threshold_kobo: 1000000 }];
const lines = (q) => [{ vendor_id: 'v', price_kobo: 890000, quantity: q }];

test('delivery is added, and dropped above the free limit', () => {
  assert.deepEqual(quoteTotals({ lines: lines(1), vendors }), { subtotal_kobo: 890000, delivery_kobo: 150000, discount_kobo: 0, total_kobo: 1040000, free_delivery_gap_kobo: 110000 });
  assert.equal(quoteTotals({ lines: lines(2), vendors }).delivery_kobo, 0);
});

test('discounts match the database rules', () => {
  assert.equal(quoteTotals({ lines: lines(1), vendors, discount: { kind: 'percent', value: 10 } }).discount_kobo, 89000);
  assert.equal(quoteTotals({ lines: lines(1), vendors, discount: { kind: 'fixed', value: 99999999 } }).total_kobo, 150000);
  const ok = { active: true, uses: 0, max_uses: 1, starts_at: '2020-01-01', ends_at: null, vendor_id: null };
  assert.equal(discountProblem(ok, ['v']), '');
  assert.match(discountProblem({ ...ok, uses: 1 }, ['v']), /not valid/);
  assert.match(discountProblem({ ...ok, vendor_id: 'other' }, ['v']), /does not apply/);
  assert.match(discountProblem(null, ['v']), /not valid/);
});
