// AI Studio: draft a storefront from a brief, then publish it.
// Requires a vendor. Uses Anthropic when ANTHROPIC_API_KEY is set, otherwise a
// deterministic template draft is returned and clearly labelled as such.
import { wrap, readJson, getAction, ok, fail, methodNotAllowed } from './_lib/http.js';
import { adminClient } from './_lib/supabase.js';
import { requireVendor } from './_lib/auth.js';
import { audit } from './_lib/audit.js';
import { rateLimit } from './_lib/rate.js';

export const config = { api: { bodyParser: false } };

const TEMPLATES = {
  editorial: { name: 'Editorial', palette: { paper: '#f7f2e9', surface: '#fffdf8', ink: '#241a16', muted: '#6b5b52', accent: '#a64f30', soft: '#f0e8da' } },
  midnight: { name: 'Midnight', palette: { paper: '#161311', surface: '#211c18', ink: '#f5ede2', muted: '#b8a99d', accent: '#e3bd74', soft: '#2c2520' } },
  market: { name: 'Market', palette: { paper: '#f4f1e8', surface: '#fffdf5', ink: '#1f2a22', muted: '#5d6b61', accent: '#2f5d46', soft: '#e7e9dd' } },
  minimal: { name: 'Minimal', palette: { paper: '#fbfbf9', surface: '#ffffff', ink: '#111111', muted: '#666666', accent: '#111111', soft: '#f0f0ec' } }
};

const hex = (v, fallback) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : fallback);
const text = (v, max = 300, fallback = '') => (typeof v === 'string' ? v.trim().slice(0, max) : fallback);

function cleanDraft(raw, template, vendor, brief, source) {
  const t = TEMPLATES[template] || TEMPLATES.editorial;
  const p = raw?.palette || {};
  const hero = raw?.hero || {};
  const about = raw?.about || {};
  const sections = Array.isArray(raw?.sections) ? raw.sections : ['hero', 'featured', 'about', 'contact'];
  const allowed = ['hero', 'featured', 'about', 'story', 'contact', 'social'];
  return {
    version: 1,
    source,
    template,
    palette: {
      paper: hex(p.paper, t.palette.paper), surface: hex(p.surface, t.palette.surface),
      ink: hex(p.ink, t.palette.ink), muted: hex(p.muted, t.palette.muted),
      accent: hex(p.accent, t.palette.accent), soft: hex(p.soft, t.palette.soft)
    },
    hero: {
      eyebrow: text(hero.eyebrow, 80, `${vendor.name} · ${vendor.slug}`),
      title: text(hero.title, 90, 'Your work, easy to find.'),
      subtitle: text(hero.subtitle, 220, brief.slice(0, 200)),
      cta: text(hero.cta, 30, 'Shop the collection')
    },
    about: {
      title: text(about.title, 60, 'Our story'),
      body: text(about.body, 900, `${vendor.name} is an independent business. ${brief}`.slice(0, 800))
    },
    sections: [...new Set(sections.filter((s) => allowed.includes(s)))].slice(0, 6),
    featured: {
      title: text(raw?.featured?.title, 60, 'Featured this season'),
      blurb: text(raw?.featured?.blurb, 200, 'A few of the pieces we are proud of right now.')
    },
    contact: { blurb: text(raw?.contact?.blurb, 200, 'Questions? Reach us on WhatsApp or email - we answer within one business day.') },
    captions: Array.isArray(raw?.captions)
      ? raw.captions.slice(0, 3).map((c) => text(c, 240)).filter(Boolean)
      : [`New from ${vendor.name}: ${brief.slice(0, 120)}`]
  };
}

function templateDraft(template, vendor, brief) {
  const t = TEMPLATES[template] || TEMPLATES.editorial;
  const titles = {
    editorial: 'Made slowly. Loved loudly.',
    midnight: 'After dark, still yours.',
    market: `Fresh finds from ${vendor.name}.`,
    minimal: 'Less noise. Better things.'
  };
  const firstLine = brief.split(/[.!?]/)[0]?.trim() || brief;
  return cleanDraft({
    palette: t.palette,
    hero: {
      eyebrow: `${vendor.name} · Independent business`,
      title: titles[template] || titles.editorial,
      subtitle: firstLine.slice(0, 200),
      cta: 'Shop the collection'
    },
    about: {
      title: 'Our story',
      body: `${vendor.name} is an independent Nigerian business. ${brief} Every order is handled by the people who make it, and we keep our customers updated from payment to delivery.`
    },
    sections: ['hero', 'featured', 'about', 'contact'],
    featured: { title: 'Featured this season', blurb: 'A few of the pieces we are proud of right now.' },
    contact: { blurb: 'Questions? Reach us on WhatsApp or email - we answer within one business day.' },
    captions: [
      `${titles[template]} New from ${vendor.name}.`,
      `Small business, real people. ${vendor.name} on JOVAN.`,
      firstLine.slice(0, 200)
    ]
  }, template, vendor, brief, 'template');
}

const SYSTEM = `You are JOVAN's storefront designer. JOVAN is a Nigerian multi-vendor marketplace.
Given a vendor's brief, return ONE strict JSON object and nothing else (no markdown fences, no commentary) with exactly this shape:
{
  "palette": { "paper": "#rrggbb", "surface": "#rrggbb", "ink": "#rrggbb", "muted": "#rrggbb", "accent": "#rrggbb", "soft": "#rrggbb" },
  "hero": { "eyebrow": "short label", "title": "max 90 chars", "subtitle": "max 220 chars", "cta": "max 30 chars" },
  "about": { "title": "max 60 chars", "body": "3-6 warm, concrete sentences, max 900 chars" },
  "sections": ["hero", "featured", "about", "contact"],
  "featured": { "title": "max 60 chars", "blurb": "max 200 chars" },
  "contact": { "blurb": "max 200 chars" },
  "captions": ["3 social captions, each max 240 chars"]
}
Rules: warm editorial English; no invented awards, statistics, testimonials or guarantees; keep the vendor's real name; ensure text/background contrast is AA (dark ink on light paper or the reverse); accent must read as an accent, not as body text.
Allowed section ids: hero, featured, about, story, contact, social.`;

async function anthropicDraft(vendor, brief, template) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: process.env.JOVAN_AI_MODEL || 'claude-sonnet-4-5',
        max_tokens: 1800,
        system: SYSTEM,
        messages: [{ role: 'user', content: `Vendor: ${vendor.name} (${vendor.slug}). Template mood: ${template}.\nBrief:\n${brief}` }]
      })
    });
    if (!res.ok) return null;
    const payload = await res.json();
    const raw = payload?.content?.[0]?.text || '';
    const json = raw.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    return JSON.parse(json);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function generate(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const me = await requireVendor(req, res);
  if (!me) return;
  if (!(await rateLimit(req, 'ai:generate', 10, 3600, me.user.id))) {
    return fail(res, 429, 'Too many drafts in an hour. Try again later.', 'rate');
  }

  const body = await readJson(req);
  const brief = text(body.brief, 2000);
  const template = TEMPLATES[body.template] ? body.template : 'editorial';
  if (brief.length < 10) return fail(res, 400, 'Tell us a little more about your store (at least 10 characters).', 'brief');

  const db = adminClient();
  const period = new Date().toISOString().slice(0, 8) + '01';
  const { data: bundle } = await db.from('subscriptions').select('plan')
    .eq('account_id', me.user.id).eq('status', 'active')
    .gt('current_period_end', new Date().toISOString()).maybeSingle();
  const limit = bundle?.plan === 'pro' || me.vendor.plan === 'pro' ? 20 : 5;
  await db.from('ai_usage').upsert({ vendor_id: me.vendor.id, period, limit_count: limit }, { onConflict: 'vendor_id,period' });
  const { data: allowed, error: creditErr } = await db.rpc('consume_ai_credit', { p_vendor_id: me.vendor.id });
  if (creditErr) return fail(res, 500, 'Could not check your AI credits');
  if (!allowed) return fail(res, 402, 'Monthly AI Studio limit reached. Upgrade to Pro for 20 drafts a month.', 'limit');

  const ai = await anthropicDraft(me.vendor, brief, template);
  const draft = cleanDraft(ai || templateDraft(template, me.vendor, brief), template, me.vendor, brief, ai ? 'ai' : 'template');

  const { data: session, error } = await db.from('ai_sessions').insert({
    vendor_id: me.vendor.id, created_by: me.user.id, prompt: brief, template,
    draft, status: 'generated'
  }).select('id').single();
  if (error) return fail(res, 500, 'Could not save this draft');

  return ok(res, { session_id: session.id, draft, source: draft.source });
}

async function publish(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const me = await requireVendor(req, res);
  if (!me) return;
  const body = await readJson(req);
  const db = adminClient();
  const { data: session } = await db.from('ai_sessions')
    .select('id, draft, vendor_id, status').eq('id', body.session_id).eq('vendor_id', me.vendor.id).maybeSingle();
  if (!session) return fail(res, 404, 'Draft not found');
  if (!session.draft || typeof session.draft !== 'object') return fail(res, 409, 'This draft is empty');

  await db.from('vendors').update({ theme: session.draft }).eq('id', me.vendor.id);
  await db.from('storefront_versions').insert({ vendor_id: me.vendor.id, created_by: me.user.id, source: 'ai', snapshot: session.draft });
  await db.from('ai_sessions').update({ status: 'published' }).eq('id', session.id);
  await audit(req, me.user.id, 'vendor.storefront.published', { entity: 'vendors', entityId: me.vendor.id, after: { session_id: session.id } });
  return ok(res, { published: true });
}

export default wrap(async (req, res) => {
  switch (getAction(req)) {
    case 'generate': return generate(req, res);
    case 'publish': return publish(req, res);
    default: return fail(res, 404, 'Unknown AI Studio action', 'action');
  }
});
