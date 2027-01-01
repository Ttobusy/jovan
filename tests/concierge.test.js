import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TOPICS, findTopic } from '../js/concierge.js';

const asks = {
  'What is BizLedger?': 'bizledger', 'Is BizLedger free?': 'bizledger', 'do i pay for bizledger': 'bizledger', 'Do my products show in BizLedger?': 'bizledger-products', 'Can I run my store from BizLedger?': 'bizledger-store', 'Do I have to confirm twice?': 'bizledger-store', 'Connect BizLedger': 'bizledger-connect', 'How do I connect my store to BizLedger?': 'bizledger-connect',
  'where do i get the bizledger key': 'bizledger-connect', 'my order is not showing in bizledger': 'bizledger-missing',
  'BizLedger is not working': 'bizledger-missing', 'it says key refused': 'bizledger-missing', 'what happens to a refund in bizledger': 'bizledger-refund',
  'how do i disconnect bizledger': 'bizledger-privacy', 'How do I buy?': 'buy', 'How do I pay?': 'pay', 'My order is pending': 'pending',
  'What is a proof code?': 'proof-code', 'Open a store': 'store', 'Share my store link': 'share-store', 'Commission': 'commission', 'Delivery fee': 'delivery-fee',
  'Can I cancel my order?': 'cancel-order', 'Pro plan': 'plans', 'I want a refund': 'refund', 'I did not get the confirmation email': 'confirm-email',
  'how many visitors did i get': 'visitors', 'where are my saved items': 'follow', 'the site is slow': 'appearance', 'is my data private': null,
  'how do I find a gift': 'gift', 'I forgot my password': 'password', 'how do i delete my store': 'delete', 'can i pay with card': 'card', 'talk to a human': 'contact'
};
for (const [q, id] of Object.entries(asks)) test(`concierge: ${q}`, () => assert.equal(findTopic(q)?.id ?? null, id));

test('help links lead to pages that exist', () => {
  const html = fs.readFileSync('support.html', 'utf8').split('<main')[1];
  const all = TOPICS.map((t) => t.answer + t.links.map(([, h]) => `href="${h}"`).join(' ')).join(' ') + html;
  for (const [, href] of all.matchAll(/href="([^"#?]+\.html)[^"]*"/g)) assert.ok(fs.existsSync(href), href);
  assert.equal(new Set(TOPICS.map((t) => t.id)).size, TOPICS.length);
});
