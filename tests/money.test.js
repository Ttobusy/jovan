import test from 'node:test';
import assert from 'node:assert/strict';
import { formatNaira, parseNairaInput, splitShares, nairaToKobo, koboToNaira } from '../js/money.js';

test('formatNaira shows whole Naira without decimals', () => {
  assert.equal(formatNaira(1250000), '₦12,500');
  assert.equal(formatNaira(0), '₦0');
});

test('formatNaira keeps kobo when they matter', () => {
  assert.equal(formatNaira(34999), '₦349.99');
  assert.equal(formatNaira(10050), '₦100.50');
});

test('naira and kobo convert exactly', () => {
  assert.equal(nairaToKobo(12.5), 1250);
  assert.equal(koboToNaira(1250), 12.5);
});

test('parseNairaInput accepts common formats', () => {
  assert.equal(parseNairaInput('12,500.50'), 1250050);
  assert.equal(parseNairaInput('₦ 1,000'), 100000);
  assert.equal(parseNairaInput('0'), 0);
});

test('parseNairaInput rejects junk and too many decimals', () => {
  assert.equal(parseNairaInput('abc'), null);
  assert.equal(parseNairaInput('12.345'), null);
  assert.equal(parseNairaInput('-5'), null);
  assert.equal(parseNairaInput(''), null);
});

test('splitShares never exceeds 100 percent', () => {
  const shares = splitShares({ a: 6000, b: 4000 }, 10000);
  assert.equal(shares.reduce((n, s) => n + s.share, 0), 100);
});

test('splitShares rounds down and leaves the remainder with the platform', () => {
  const shares = splitShares({ a: 3333, b: 3333 }, 10000);
  assert.ok(shares.reduce((n, s) => n + s.share, 0) <= 100);
  assert.equal(shares[0].share, 33.33);
});
