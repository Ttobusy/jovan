import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { activeOffer, PLANS, pinFirst, rotateDaily } from '../js/plans.js';

const now = new Date('2026-12-31T12:00:00+01:00').getTime();
test('the offer bar needs a bundle and stops after its last day', () => {
  const v = (plan, ends) => ({ plan, theme: { offer: { text: 'Hi', ends } } });
  assert.equal(activeOffer(v('free'), now), null);
  assert.equal(activeOffer(v('featured', '2026-12-30'), now), null);
  assert.equal(activeOffer(v('featured', '2026-12-31'), now).left, 'Ends today');
  assert.equal(activeOffer(v('pro', '2027-01-01'), now).left, 'Ends tomorrow');
  assert.equal(activeOffer(v('pro', null), now).left, '');
});
test('pins only work on Pro and keep the chosen order', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }], ids = (plan) => pinFirst({ plan, theme: { pins: ['c', 'b'] } }, list).map((p) => p.id).join('');
  assert.equal(ids('pro'), 'cba'); assert.equal(ids('featured'), 'abc');
});
test('every paid store gets its turn in first place', () => {
  const s = [{ id: '1' }, { id: '2' }, { id: '3' }];
  assert.deepEqual([0, 1, 2].map((d) => rotateDaily(s, d)[0].id).sort(), ['1', '2', '3']);
});
test('the database lists the same benefits as the site', () => {
  const sql = fs.readFileSync(new URL('../supabase/migrations/20261231000300_bundle_value.sql', import.meta.url), 'utf8');
  for (const p of Object.values(PLANS)) assert.ok(sql.includes(JSON.stringify(p.includes)));
});
