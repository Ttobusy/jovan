// Sends a store's products, and its paid and refunded orders, to its BizLedger books.
// The database queues them (20270101000100 and 20270101000200). Every request
// carries the order number, so BizLedger records a repeat only once.
import crypto from 'node:crypto';

const BASE = () => (process.env.BIZLEDGER_URL || 'https://jdashboardy.vercel.app').replace(/\/$/, '');
const MAX_ATTEMPTS = 12;

export const isKey = (value) => /^bl_[\w-]{20,64}$/.test(value);

// The key is stored encrypted. Without the server's own secret it is unreadable.
const secret = () => Buffer.from(crypto.hkdfSync('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY || '', 'jovan', 'bizledger-key', 32));
export function sealKey(key) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', secret(), iv);
  const body = Buffer.concat([c.update(key, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
export function openKey(sealed) {
  const b = Buffer.from(sealed, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', secret(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}

const naira = (kobo) => Number(kobo) / 100;
const sum = (rows, key) => rows.reduce((n, r) => n + Number(r[key]), 0);

/** One product as BizLedger shows it. A product that is gone has no row. */
export function listingFor(queued, product) {
  const base = { id: queued.product_id, version: queued.version };
  if (!product) return { ...base, deleted: true };
  const image = Array.isArray(product.images) ? product.images.find((u) => typeof u === 'string' && u) : null;
  const site = (process.env.JOVAN_SITE_URL || '').replace(/\/$/, '');
  return {
    ...base, listed: product.status === 'active', name: product.title, type: product.kind,
    price: naira(product.price_kobo), old_price: product.compare_at_kobo ? naira(product.compare_at_kobo) : null,
    stock: product.kind === 'service' ? null : product.stock,
    description: (product.description || '').slice(0, 1200) || null,
    category: product.custom_category || product.categories?.name || null,
    image: !image ? null : /^https?:/.test(image) ? image : `${site}/${image.replace(/^\//, '')}`
  };
}

// "Ankara Bag × 2, Ankara Purse": what a cost was for, in words.
const named = (lines) => lines.map((l) => l.title_snapshot + (l.quantity > 1 ? ` × ${l.quantity}` : '')).join(', ').slice(0, 200);

/**
 * What BizLedger should be told. `lines` are this store's items only.
 * Paid directly: the store received the whole total, with delivery.
 * Paid through JOVAN: the store's part is its items; delivery and discounts
 * are not in its settlement. Either way JOVAN's commission is a cost.
 * No buyer details are sent.
 */
export function requestsFor(event, { order, lines, charge, allLinesKobo }) {
  const ref = `jovan:${order.order_number}`;
  const direct = order.payment_method === 'vendor_direct';
  const linesKobo = sum(lines, 'line_total_kobo');
  const commission = sum(lines, 'commission_kobo');

  if (event.event === 'paid') {
    const items = lines.map((l) => ({ source_id: l.product_id || undefined, name: l.title_snapshot, qty: l.quantity, unit_price: naira(l.unit_price_kobo) }));
    if (direct && Number(order.delivery_kobo) > 0) items.push({ name: 'Delivery', qty: 1, unit_price: naira(order.delivery_kobo) });
    const out = [['sales', {
      external_id: ref, reference: order.order_number, sold_at: event.created_at, items,
      discount: direct ? naira(order.discount_kobo) : 0,
      paid: naira(direct ? order.total_kobo : linesKobo),
      method: direct ? 'Bank transfer' : 'JOVAN',
      prices_include_tax: true, match_names: true
    }]];
    if (commission > 0) out.push(['expenses', {
      external_id: `${ref}:commission`, amount: naira(commission), spent_at: event.created_at,
      description: `JOVAN commission: ${named(lines)}`
    }]);
    return out;
  }

  const refunded = order.refunded_kobo == null ? Number(order.total_kobo) : Number(order.refunded_kobo);
  const full = refunded >= Number(order.total_kobo);
  const reason = `Refunded on JOVAN, ${order.order_number}`;
  const out = [];
  if (full) out.push(['cancel-sale', { external_id: ref, reason }]);
  else {
    const share = direct ? refunded : Math.floor(refunded * linesKobo / (allLinesKobo || linesKobo || 1));
    if (share > 0) out.push(['expenses', { external_id: `${ref}:refund`, amount: naira(share), spent_at: event.created_at, description: `Part refund on JOVAN: ${named(lines)}` }]);
  }
  // Commission already paid to JOVAN stays a cost. Waived commission does not.
  const commissionBack = direct ? charge?.status !== 'paid' && (full || charge?.status === 'waived') : full;
  if (commission > 0 && commissionBack) out.push(['cancel-expense', { external_id: `${ref}:commission`, reason }]);
  return out;
}

async function call(path, key, body, signal) {
  const res = await fetch(`${BASE()}/api/v1/${path}`, {
    method: body ? 'POST' : 'GET', redirect: 'error', signal,
    headers: { authorization: `Bearer ${key}`, ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

/** Whose books a key opens. Returns { business } or { error }. */
export async function checkKey(key) {
  try {
    const { status, data } = await call('check', key, null, AbortSignal.timeout(8000));
    if (status === 200 && data.business) return { business: String(data.business).slice(0, 120) };
    if (status === 401) return { error: 'BizLedger does not recognise that key. Copy it again, or make a new one.' };
  } catch { /* unreachable */ }
  return { error: 'BizLedger did not answer. Nothing was saved. Try again in a minute.' };
}

/** Lets the owner of these books run the store from BizLedger. Returns the sealed secret, or null. */
export async function shareStore(key, vendor) {
  const shared = crypto.randomBytes(32).toString('base64url');
  try {
    const { status } = await call('store', key, { id: vendor.id, name: vendor.name, secret: shared }, AbortSignal.timeout(8000));
    return status === 200 ? sealKey(shared) : null;
  } catch { return null; }
}

/** True when this sealed key is the one BizLedger is asking about. */
export function holdsKey(sealed, keyHash) {
  if (!/^[0-9a-f]{64}$/.test(String(keyHash))) return false;
  return crypto.timingSafeEqual(Buffer.from(sha(openKey(sealed))), Buffer.from(keyHash));
}

/** A pass looks like store.expiry.nonce.signature. Returns its parts, or null. */
export function readPass(pass) {
  const m = /^([0-9a-f-]{36})\.(\d{10})\.([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(String(pass));
  return m && { vendorId: m[1], expires: Number(m[2]), nonce: m[3], signature: m[4], body: `${m[1]}.${m[2]}.${m[3]}` };
}

const sha = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
/** True when BizLedger signed this pass with the shared secret and it is still fresh. */
export function passIsGood(pass, shared, now = Date.now() / 1000) {
  const expected = sha(shared + sha(shared + pass.body));
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(pass.signature)) && pass.expires >= now && pass.expires <= now + 120;
}

/** Lets BizLedger hand the products back to the owner. The link is going either way. */
export async function releaseListings(sealed) {
  try { await call('products', openKey(sealed), { disconnect: true }, AbortSignal.timeout(4000)); } catch { /* unreachable or unreadable */ }
}

/** Waits for a new key: nothing queued is lost. */
async function keyRefused(db, vendorId, link) {
  const { data: changed } = await db.from('bizledger_links').update({ status: 'key_rejected' })
    .eq('vendor_id', vendorId).eq('status', 'on').eq('key_cipher', link.key_cipher).select('vendor_id');
  if (changed?.length) await db.rpc('send_notification', {
    p_user: link.vendors?.owner_id, p_kind: 'bizledger', p_title: 'BizLedger is disconnected',
    p_body: 'Your products and orders are no longer reaching BizLedger. Paste a new key in Settings and everything waiting will be sent.', p_data: {}
  });
}

const retryAt = (attempts) => new Date(Date.now() + Math.min(2 ** attempts * 60000, 12 * 3600000)).toISOString();
const reason = (err) => err.name === 'TimeoutError' || err.name === 'AbortError' || err.message === 'fetch failed' ? 'BizLedger did not answer.' : String(err.message).slice(0, 300);

async function sendListings(db, vendorId, rows, link, signal) {
  const later = (row, error) => row.attempts >= MAX_ATTEMPTS ? { status: 'failed', error } : { status: 'pending', error, next_try_at: retryAt(row.attempts) };
  const finish = (how) => db.rpc('finish_bizledger_listings', {
    p_vendor: vendorId, p_rows: rows.map((r) => ({ product_id: r.product_id, version: r.version, ...how(r) }))
  });
  try {
    const { data: products, error } = await db.from('products')
      .select('id, title, description, price_kobo, compare_at_kobo, stock, kind, status, images, custom_category, categories(name)')
      .in('id', rows.map((r) => r.product_id));
    if (error) throw new Error(error.message);
    let key;
    try { key = openKey(link.key_cipher); } catch { key = null; }
    const { status, data } = key
      ? await call('products', key, { items: rows.map((r) => listingFor(r, products.find((p) => p.id === r.product_id))) }, signal)
      : { status: 401, data: {} };
    if (status === 401) {
      await keyRefused(db, vendorId, link);
      return finish((r) => ({ status: 'pending', attempts: r.attempts - 1, next_try_at: new Date().toISOString(), error: 'BizLedger refused the key.' }));
    }
    if (status !== 200) return finish((r) => later(r, String(data.error || `BizLedger answered ${status}`).slice(0, 300)));
    const errors = Object.fromEntries((data.results || []).filter((r) => r.error).map((r) => [r.id, String(r.error).slice(0, 300)]));
    await finish((r) => errors[r.product_id] ? { status: 'failed', error: errors[r.product_id] } : { status: 'sent' });
    await db.from('bizledger_links').update({ last_sent_at: new Date().toISOString() }).eq('vendor_id', vendorId);
  } catch (err) { await finish((r) => later(r, reason(err))); }
}

async function sendOne(db, event, links, signal) {
  const save = (fields) => db.from('bizledger_events').update(fields).eq('id', event.id);
  const later = (last_error) => event.attempts >= MAX_ATTEMPTS
    ? save({ status: 'failed', last_error })
    : save({ last_error, next_try_at: retryAt(event.attempts) });
  try {
    const read = (q) => q.then(({ data, error }) => { if (error) throw new Error(error.message); return data; });
    const [order, all, charge, paid] = await Promise.all([
      read(db.from('orders').select('order_number, payment_method, total_kobo, delivery_kobo, discount_kobo, refunded_kobo').eq('id', event.order_id).maybeSingle()),
      read(db.from('order_items').select('vendor_id, product_id, title_snapshot, quantity, unit_price_kobo, line_total_kobo, commission_kobo').eq('order_id', event.order_id)),
      read(db.from('commission_charges').select('status').eq('order_id', event.order_id).eq('vendor_id', event.vendor_id).maybeSingle()),
      event.event === 'refunded'
        ? read(db.from('bizledger_events').select('status').eq('order_id', event.order_id).eq('vendor_id', event.vendor_id).eq('event', 'paid').maybeSingle())
        : null
    ]);
    if (event.event === 'refunded' && paid?.status !== 'sent') return save({ status: 'skipped', last_error: 'The order itself never reached BizLedger.' });

    let key;
    try { key = openKey(links[event.vendor_id].key_cipher); } catch { key = null; }
    const lines = all.filter((l) => l.vendor_id === event.vendor_id);
    for (const [path, body] of requestsFor(event, { order, lines, charge, allLinesKobo: sum(all, 'line_total_kobo') })) {
      const { status, data } = key ? await call(path, key, body, signal) : { status: 401, data: {} };
      if (status === 200 || status === 201) continue;
      if (status === 401) {
        // Keep the order waiting: a new key sends it.
        await keyRefused(db, event.vendor_id, links[event.vendor_id]);
        return save({ attempts: event.attempts - 1, next_try_at: new Date().toISOString(), last_error: 'BizLedger refused the key.' });
      }
      const message = String(data.error || `BizLedger answered ${status}`).slice(0, 300);
      return status === 400 || status === 413 || status === 422 ? save({ status: 'failed', last_error: message }) : later(message);
    }
    await save({ status: 'sent', last_error: null });
    await db.from('bizledger_links').update({ last_sent_at: new Date().toISOString() }).eq('vendor_id', event.vendor_id);
  } catch (err) {
    await later(reason(err));
  }
}

const linksOf = async (db, rows) => {
  const { data } = await db.from('bizledger_links').select('vendor_id, key_cipher, vendors(owner_id)').in('vendor_id', [...new Set(rows.map((r) => r.vendor_id))]);
  return Object.fromEntries((data || []).map((l) => [l.vendor_id, l]));
};

/** Products first, so that an order finds the product it is for. */
async function flushListings(db, vendorId, signal) {
  for (let round = 0; round < 10 && !signal.aborted; round++) {
    const { data: rows, error } = await db.rpc('claim_bizledger_listings', { p_vendor: vendorId, p_limit: 100 });
    if (error) { console.warn('BizLedger products:', error.message); return; }
    if (!rows?.length) return;
    const links = await linksOf(db, rows);
    const batches = [];
    for (const id of Object.keys(links)) {
      const mine = rows.filter((r) => r.vendor_id === id);
      for (let i = 0; i < mine.length; i += 25) batches.push([id, mine.slice(i, i + 25)]);
    }
    await Promise.all(batches.map(([id, mine]) => sendListings(db, id, mine, links[id], signal)));
  }
}

/** Sends what is due. Never throws: bookkeeping must not break a payment. */
export async function flushBizLedger(db, { vendorId = null, budgetMs = 4000 } = {}) {
  try {
    const signal = AbortSignal.timeout(budgetMs);
    await flushListings(db, vendorId, signal);
    for (let round = 0; round < 10 && !signal.aborted; round++) {
      const { data: events, error } = await db.rpc('claim_bizledger_events', { p_vendor: vendorId, p_limit: 10 });
      if (error) { console.warn('BizLedger queue:', error.message); return; }
      if (!events?.length) return;
      const links = await linksOf(db, events);
      await Promise.all(events.map((e) => sendOne(db, e, links, signal)));
    }
  } catch (err) { console.warn('BizLedger:', err.message); }
}
