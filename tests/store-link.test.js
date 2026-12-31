import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSlug, sourceOf } from '../api/store.js';

test('store links survive capitals and what chats add around them', () => {
  assert.equal(cleanSlug('ADA-Ceramics'), 'ada-ceramics');
  assert.equal(cleanSlug('ada-ceramics).'), 'ada-ceramics');
  assert.equal(cleanSlug('ada-ceramics%20hello'), 'ada-ceramics');
  assert.equal(cleanSlug('<script>'), '');
  assert.equal(cleanSlug('%E0%A4%A'), '');
});

test('visits are credited to the app they came from', () => {
  assert.equal(sourceOf('https://l.instagram.com/?u=x'), 'instagram');
  assert.equal(sourceOf('https://wa.me/'), 'whatsapp');
  assert.equal(sourceOf('https://example.com/'), '');
});
