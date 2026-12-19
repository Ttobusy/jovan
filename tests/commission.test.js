import test from 'node:test';
import assert from 'node:assert/strict';
import { commissionKobo, vendorNetKobo } from '../js/commission.js';

test('commission uses basis points', () => {
  assert.equal(commissionKobo(2500000, 1200), 300000); // 12% of ₦25,000
  assert.equal(commissionKobo(100000, 700), 7000);     // 7%
  assert.equal(commissionKobo(100000, 2200), 22000);   // 22%
});

test('net plus commission equals the line total', () => {
  const amount = 34999;
  const bps = 1500;
  assert.equal(commissionKobo(amount, bps) + vendorNetKobo(amount, bps), amount);
});

test('rounding is always in the vendor favour at the kobo level', () => {
  assert.equal(commissionKobo(99, 1500), 14); // floor(14.85)
});

test('rates are clamped to 0-100%', () => {
  assert.equal(commissionKobo(10000, -5), 0);
  assert.equal(commissionKobo(10000, 20000), 10000);
});

test('garbage input is treated as zero, never NaN', () => {
  assert.equal(commissionKobo(undefined, 1200), 0);
  assert.equal(commissionKobo('abc', 1200), 0);
});
