// Tiny HTTP helpers for Vercel Node functions.
export function send(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(body === undefined ? '' : JSON.stringify(body));
}

export const ok = (res, body = { ok: true }) => send(res, 200, body);
export const fail = (res, status, error, code = '') => send(res, status, { error, code });

export function methodNotAllowed(res, allowed) {
  send(res, 405, { error: 'Method not allowed', code: 'method' }, { allow: allowed.join(', ') });
}

export async function readRawBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') return req.body;
    if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
    // A pre-parsed body means the runtime ignored bodyParser:false. The webhook
    // then fails signature verification (secure) instead of crashing.
    return JSON.stringify(req.body);
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  return Buffer.concat(chunks).toString('utf8');
}

export async function readJson(req) {
  const raw = await readRawBody(req);
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { throw Object.assign(new Error('Invalid JSON body'), { status: 400 }); }
}

export function getAction(req) {
  return new URL(req.url, 'http://localhost').searchParams.get('action') || '';
}

export function getQuery(req, key) {
  return new URL(req.url, 'http://localhost').searchParams.get(key) || '';
}

export function noStore(res) {
  res.setHeader('cache-control', 'no-store');
}

export function clientIp(req) {
  return (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || null;
}

export function userAgent(req) {
  return String(req.headers['user-agent'] || '').slice(0, 500) || null;
}

export function wrap(handler) {
  return async (req, res) => {
    try { await handler(req, res); }
    catch (err) {
      const status = err.status || 500;
      if (status >= 500) console.error(err);
      if (!res.writableEnded) fail(res, status, status >= 500 ? 'Something went wrong. Please try again.' : err.message, err.code || '');
    }
  };
}
