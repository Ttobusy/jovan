// Browser → serverless API helper. Adds the Supabase access token.
import { supabase } from './supabase.js';
import { demoOn, loadDemo } from './demo.js';

export class ApiError extends Error {
  constructor(message, status = 0, code = '') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export async function api(path, { method = 'GET', body, headers = {} } = {}) {
  if (demoOn) return (await loadDemo()).api(path, { body });
  const h = { ...headers };
  if (body !== undefined) h['content-type'] = 'application/json';
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) h.authorization = `Bearer ${token}`;
  }

  let res;
  try {
    res = await fetch(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError('Network error. Check your connection and try again.', 0, 'network');
  }

  const text = await res.text();
  let payload = null;
  try { payload = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
  if (!res.ok) {
    throw new ApiError(payload?.error || `Request failed (${res.status})`, res.status, payload?.code || '');
  }
  if (method !== 'GET') dispatchEvent(new Event('jovan:changed'));
  return payload;
}
