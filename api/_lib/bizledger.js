// Sends a store's paid and refunded orders to its BizLedger books.
// The database queues them (20270101000100_bizledger_orders.sql). Every request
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
    const items = lines.map((l) => ({ name: l.title_snapshot, qty: l.quantity, unit_price: naira(l.unit_price_kobo) }));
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
      description: `JOVAN commission on ${order.order_number}`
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
    if (share > 0) out.push(['expenses', { external_id: `${ref}:refund`, amount: naira(share), spent_at: event.created_at, description: `Part refund on JOVAN order ${order.order_number}` }]);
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

async function sendOne(db, event, links, signal) {
  const save = (fields) => db.from('bizledger_events').update(fields).eq('id', event.id);
  const later = (last_error) => event.attempts >= MAX_ATTEMPTS
    ? save({ status: 'failed', last_error })
    : save({ last_error, next_try_at: new Date(Date.now() + Math.min(2 ** event.attempts * 60000, 12 * 3600000)).toISOString() });
  try {
    const read = (q) => q.then(({ data, error }) => { if (error) throw new Error(error.message); return data; });
    const [order, all, charge, paid] = await Promise.all([
      read(db.from('orders').select('order_number, payment_method, total_kobo, delivery_kobo, discount_kobo, refunded_kobo').eq('id', event.order_id).maybeSingle()),
      read(db.from('order_items').select('vendor_id, title_snapshot, quantity, unit_price_kobo, line_total_kobo, commission_kobo').eq('order_id', event.order_id)),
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
        const { data: changed } = await db.from('bizledger_links').update({ status: 'key_rejected' })
          .eq('vendor_id', event.vendor_id).eq('status', 'on').eq('key_cipher', links[event.vendor_id].key_cipher).select('vendor_id');
        if (changed?.length) await db.rpc('send_notification', {
          p_user: links[event.vendor_id].vendors?.owner_id, p_kind: 'bizledger', p_title: 'BizLedger is disconnected',
          p_body: 'Your orders are no longer reaching BizLedger. Paste a new key in Settings and the waiting orders will be sent.', p_data: {}
        });
        return save({ attempts: event.attempts - 1, next_try_at: new Date().toISOString(), last_error: 'BizLedger refused the key.' });
      }
      const message = String(data.error || `BizLedger answered ${status}`).slice(0, 300);
      return status === 400 || status === 413 || status === 422 ? save({ status: 'failed', last_error: message }) : later(message);
    }
    await save({ status: 'sent', last_error: null });
    await db.from('bizledger_links').update({ last_sent_at: new Date().toISOString() }).eq('vendor_id', event.vendor_id);
  } catch (err) {
    await later(err.name === 'TimeoutError' || err.name === 'AbortError' || err.message === 'fetch failed' ? 'BizLedger did not answer.' : String(err.message).slice(0, 300));
  }
}

/** Sends what is due. Never throws: bookkeeping must not break a payment. */
export async function flushBizLedger(db, { vendorId = null, budgetMs = 4000 } = {}) {
  try {
    const signal = AbortSignal.timeout(budgetMs);
    for (let round = 0; round < 10 && !signal.aborted; round++) {
      const { data: events, error } = await db.rpc('claim_bizledger_events', { p_vendor: vendorId, p_limit: 10 });
      if (error) { console.warn('BizLedger queue:', error.message); return; }
      if (!events?.length) return;
      const { data: rows } = await db.from('bizledger_links').select('vendor_id, key_cipher, vendors(owner_id)').in('vendor_id', [...new Set(events.map((e) => e.vendor_id))]);
      const links = Object.fromEntries((rows || []).map((l) => [l.vendor_id, l]));
      await Promise.all(events.map((e) => sendOne(db, e, links, signal)));
    }
  } catch (err) { console.warn('BizLedger:', err.message); }
}
