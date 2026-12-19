import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

process.env.PAYSTACK_SECRET_KEY = 'sk_test_unit_secret';
const { verifySignature } = await import('../api/_lib/paystack.js');

const raw = JSON.stringify({ event: 'charge.success', data: { id: 1, reference: 'JV-TEST' } });
const good = crypto.createHmac('sha512', 'sk_test_unit_secret').update(raw).digest('hex');

test('accepts a correct HMAC SHA512 signature', () => {
  assert.equal(verifySignature(raw, good), true);
});

test('rejects a tampered body', () => {
  assert.equal(verifySignature(raw + ' ', good), false);
});

test('rejects a wrong or missing signature', () => {
  assert.equal(verifySignature(raw, 'deadbeef'), false);
  assert.equal(verifySignature(raw, undefined), false);
});
