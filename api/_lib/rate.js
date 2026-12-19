import { adminClient } from './supabase.js';
import { clientIp } from './http.js';

/**
 * Shared rate limiter backed by Postgres (works across serverless instances).
 * Returns true when the request may proceed. Fails open on limiter errors.
 */
export async function rateLimit(req, key, limit = 60, windowSeconds = 60, userId = null) {
  try {
    const id = userId || clientIp(req) || 'unknown';
    const { data, error } = await adminClient().rpc('check_rate_limit', {
      p_key: `${key}:${id}`, p_limit: limit, p_window_seconds: windowSeconds
    });
    if (error) { console.warn('Rate limiter:', error.message); return true; }
    return data !== false;
  } catch (err) {
    console.warn('Rate limiter:', err.message);
    return true;
  }
}
