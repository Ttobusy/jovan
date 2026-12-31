import test from 'node:test';
import assert from 'node:assert/strict';
import { canRecordRefund, refundMessage } from '../api/_lib/refunds.js';

test('paid transfer orders can be refunded, whoever was paid', () => {
  for (const payment_method of ['manual_transfer', 'vendor_direct']) {
    assert.equal(canRecordRefund({ payment_method, payment_status: 'success' }), true);
    assert.equal(canRecordRefund({ payment_method, payment_status: 'pending' }), false);
    assert.equal(canRecordRefund({ payment_method, payment_status: 'refunded' }), false);
  }
  assert.equal(canRecordRefund({ payment_method: 'paystack', payment_status: 'success' }), false);
});

test('the refund message names whoever holds the money', () => {
  const direct = refundMessage('vendor_direct', 1040000);
  assert.match(direct, /10,400 Naira/);
  assert.match(direct, /store sends it/);
  assert.doesNotMatch(direct, /JOVAN account/);
  assert.match(refundMessage('manual_transfer', 1040000), /JOVAN account/);
});
