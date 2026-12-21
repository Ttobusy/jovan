import test from 'node:test';
import assert from 'node:assert/strict';
import { analyseBrief, buildTemplateDraft, TEMPLATES } from '../api/_lib/draft.js';

test('a cake brief is recognised as food in Lagos', () => {
  const a = analyseBrief('A small cake studio in Lagos making wedding cakes');
  assert.equal(a.category.id, 'food');
  assert.equal(a.city, 'Lagos');
});

test('a draft has the full storefront shape', () => {
  const d = buildTemplateDraft({ template: 'editorial', vendor: { name: 'Ada Cakes' }, brief: 'Cake studio in Lagos. Warm and elegant with gold.' });
  assert.ok(d.hero.title);
  assert.ok(d.hero.eyebrow.includes('Ada Cakes'));
  assert.ok(d.about.body.includes('Ada Cakes'));
  assert.ok(d.captions.length >= 3);
  assert.ok(d.sections.includes('hero'));
  assert.ok(d.sections.includes('contact'));
  assert.match(d.palette.accent, /^#[0-9a-f]{6}$/i);
  assert.ok(d.featured.title && d.contact.blurb);
});

test('an explicit colour beats the category default', () => {
  const d = buildTemplateDraft({ vendor: { name: 'X' }, brief: 'Ceramics with a blue glaze' });
  assert.equal(d.palette.accent, '#2d4e6b');
});

test('services get a booking call to action', () => {
  const d = buildTemplateDraft({ vendor: { name: 'Studio' }, brief: 'Photography studio in Abuja. We shoot weddings and portraits. Book a session.' });
  assert.equal(d.hero.cta, 'Book a session');
});

test('the same brief always gives the same draft', () => {
  const args = { template: 'market', vendor: { name: 'A' }, brief: 'Fashion in Kano' };
  assert.deepEqual(buildTemplateDraft(args), buildTemplateDraft(args));
});

test('an unknown brief still gives a usable draft', () => {
  const d = buildTemplateDraft({ vendor: { name: 'Shop' }, brief: 'We sell things' });
  assert.equal(d.palette.paper, TEMPLATES.editorial.palette.paper);
  assert.ok(d.hero.title.length > 3);
  assert.ok(d.about.body.length > 20);
});

test('delivery language is reflected in the copy', () => {
  const withDelivery = buildTemplateDraft({ vendor: { name: 'X' }, brief: 'We make bags and deliver nationwide.' });
  const without = buildTemplateDraft({ vendor: { name: 'X' }, brief: 'We make bags.' });
  assert.ok(/nationwide/i.test(withDelivery.about.body));
  assert.ok(!/nationwide/i.test(without.about.body));
});
