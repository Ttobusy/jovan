import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { proofCode, readProofCode, sameReference } from '../js/proof-code.js';

test('a code reads back to the record it came from', () => {
  for (const kind of ['order', 'bundle', 'commission']) for (let i = 0; i < 300; i++) {
    const id = crypto.randomUUID();
    const code = proofCode(kind, id);
    const back = readProofCode(code);
    assert.equal(back.kind, kind);
    assert.equal(back.code, code);
    assert.ok(back.from <= id && id <= back.to, `${id} outside its range`);
  }
});

test('typing it badly still works', () => {
  const id = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
  const code = proofCode('order', id);
  for (const typed of [code.toLowerCase(), code.replace(/-/g, ''), code.replace(/-/g, ' '), ` ${code} `, code.replace(/0/g, 'O').replace(/1/g, 'l'),
    `TRF/JOVAN ORDER ${code} FROM ADA`, `NIP${code.replace(/-/g, '')}/OPAY`]) assert.equal(readProofCode(typed)?.code, code, typed);
});

test('any single wrong character is caught', () => {
  const code = proofCode('bundle', 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d');
  for (let i = 3; i < code.length; i++) for (const c of '0123456789ABCDEFGHJKMNPQRSTVWXYZ') {
    if (code[i] === '-' || code[i] === c) continue;
    assert.equal(readProofCode(code.slice(0, i) + c + code.slice(i + 1))?.error, 'typo');
  }
});

test('codes given out before still open', () => {
  assert.deepEqual(readProofCode('jb-a1b2c3d4'), { kind: 'bundle', code: 'JB-A1B2C3D4', from: 'a1b2c3d4-0000-0000-0000-000000000000', to: 'a1b2c3d4-ffff-ffff-ffff-ffffffffffff' });
});

test('order numbers and references are not mistaken for codes', () => {
  for (const x of ['JV261219-A1B2C3', '100004251219', '', null, 'hello']) assert.equal(readProofCode(x), null);
});

test('the same bank reference is spotted whatever the spacing', () => {
  assert.ok(sameReference('1000 0425-ab', '10000425AB'));
  assert.ok(!sameReference('', ''));
  assert.ok(!sameReference('12345', '12346'));
});
