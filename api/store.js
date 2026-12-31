// Store router. GET /s/<store> is the short link vendors share: it gives chat
// apps the store's own name and picture, then opens the store. POST ?action=view
// counts a visit without cookies, names or stored IP addresses.
import crypto from 'node:crypto';
import { wrap, readJson, getAction, getQuery, ok, fail, methodNotAllowed, clientIp, userAgent } from './_lib/http.js';
import { adminClient } from './_lib/supabase.js';
import { getAuthUser } from './_lib/auth.js';
import { rateLimit } from './_lib/rate.js';

export const config = { api: { bodyParser: false } };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp\/|telegram|headless|lighthouse|curl|wget|python|monitor/i;
const SOURCES = [
  ['whatsapp', /whatsapp|wa\.me/i], ['instagram', /instagram/i], ['facebook', /facebook|fb\.|fban|fbav/i],
  ['tiktok', /tiktok|musical_ly|bytedance/i], ['x', /(^|\/\/|\.)(x|twitter|t)\.co/i], ['google', /google\./i]
];
export const sourceOf = (text) => SOURCES.find(([, re]) => re.test(String(text || '')))?.[0] || '';
const KNOWN = new Set([...SOURCES.map(([n]) => n), 'link', 'jovan', 'website', 'direct']);

/** The store name from a link, without what chats add around it: "Ada-Ceramics)." */
export const cleanSlug = (raw) => {
  let s = String(raw || '');
  try { s = decodeURIComponent(s); } catch { /* keep it as typed */ }
  return s.trim().toLowerCase().replace(/[^a-z0-9-].*$/, '').replace(/-+$/, '').slice(0, 40);
};

async function openStore(req, res) {
  if (!['GET', 'HEAD'].includes(req.method)) return methodNotAllowed(res, ['GET']);
  const path = new URL(req.url, 'http://localhost').pathname;
  const asked = cleanSlug(getQuery(req, 'slug') || req.query?.slug || (path.startsWith('/s/') ? path.slice(3) : ''));
  const via = getQuery(req, 'via') || sourceOf(req.headers.referer) || sourceOf(userAgent(req)) || 'link';

  let store = null;
  if (asked) {
    try {
      const db = adminClient();
      const read = (slug) => db.from('vendors').select('slug, name, tagline, logo_url, banner_url').eq('slug', slug).eq('status', 'published').maybeSingle();
      store = (await read(asked)).data;
      if (!store) {
        const { data: now } = await db.rpc('find_store', { p_slug: asked });
        if (now) store = (await read(now)).data;
      }
    } catch (err) { console.warn('Store link:', err.message); } // the store page still opens
  }

  const host = /^[a-z0-9.:-]+$/i.test(req.headers.host || '') ? req.headers.host : 'jovanon.vercel.app';
  const origin = `${/^localhost|^127\./.test(host) ? 'http' : 'https'}://${host}`;
  const to = asked
    ? `/store.html?slug=${encodeURIComponent(store?.slug || asked)}&via=${encodeURIComponent(KNOWN.has(via) ? via : 'link')}`
    : '/marketplace.html';
  const title = store ? `${store.name} on JOVAN` : 'JOVAN store';
  const about = store?.tagline || (store ? `Shop ${store.name} on JOVAN.` : 'Shop independent Nigerian stores on JOVAN.');
  const picture = [store?.banner_url, store?.logo_url].find((u) => /^https:\/\//.test(u || '')) || `${origin}/assets/icon-512.png`;

  res.statusCode = 200;
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(about)}">
<link rel="canonical" href="${esc(origin)}/s/${esc(store?.slug || asked)}"><link rel="icon" href="/assets/favicon.svg?v=2">
<meta property="og:type" content="website"><meta property="og:site_name" content="JOVAN"><meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(about)}"><meta property="og:url" content="${esc(origin)}/s/${esc(store?.slug || asked)}">
<meta property="og:image" content="${esc(picture)}"><meta name="twitter:card" content="${store?.banner_url ? 'summary_large_image' : 'summary'}">
<meta http-equiv="refresh" content="0;url=${esc(to)}">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px system-ui,sans-serif;background:#f7f2e9;color:#241a16}a{color:#a64f30}@media(prefers-color-scheme:dark){body{background:#14100e;color:#f4ebdd}a{color:#e07a55}}</style>
</head><body><p>Opening <a href="${esc(to)}">${esc(store?.name || 'the store')}</a></p></body></html>`);
}

async function recordView(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const ua = userAgent(req) || '';
  if (!ua || BOT.test(ua)) return ok(res, { counted: false });
  if (!(await rateLimit(req, 'store:view', 120, 600))) return ok(res, { counted: false });
  const body = await readJson(req);
  if (!UUID.test(String(body.vendor_id || ''))) return fail(res, 400, 'Invalid store', 'store');

  const db = adminClient();
  const { data: vendor } = await db.from('vendors').select('id, owner_id').eq('id', body.vendor_id).eq('status', 'published').maybeSingle();
  if (!vendor) return ok(res, { counted: false });
  const user = await getAuthUser(req).catch(() => null);
  if (user?.id === vendor.owner_id) return ok(res, { counted: false }); // your own visits are not customers

  let product = null;
  if (UUID.test(String(body.product_id || ''))) {
    const { data } = await db.from('products').select('id').eq('id', body.product_id).eq('vendor_id', vendor.id).maybeSingle();
    product = data?.id || null;
  }
  const day = new Date().toISOString().slice(0, 10);
  const visitor = crypto.createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY || 'local')
    .update(`${day}|${clientIp(req)}|${ua}`).digest('hex').slice(0, 24);
  const said = KNOWN.has(body.source) ? body.source : 'direct';
  let city = '';
  try { city = decodeURIComponent(String(req.headers['x-vercel-ip-city'] || '')).slice(0, 60); } catch { /* leave it out */ }
  const { data, error } = await db.rpc('record_store_view', {
    p_vendor: vendor.id, p_product: product, p_visitor: visitor,
    p_source: ['direct', 'link'].includes(said) ? sourceOf(ua) || said : said,
    p_device: /ipad|tablet/i.test(ua) ? 'tablet' : /mobi|android|iphone/i.test(ua) ? 'phone' : 'computer',
    p_city: city
  });
  if (error) { console.warn('Store view:', error.message); return ok(res, { counted: false }); }
  return ok(res, { counted: Boolean(data) });
}

export default wrap(async (req, res) => (getAction(req) === 'view' ? recordView(req, res) : openStore(req, res)));
