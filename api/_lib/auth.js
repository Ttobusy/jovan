import { adminClient } from './supabase.js';
import { fail } from './http.js';

export async function getAuthUser(req) {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return null;
  // Validate the user's JWT with the server client. This does not trust the
  // token's contents - GoTrue verifies its signature and expiry.
  const { data, error } = await adminClient().auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user;
}

export async function getProfile(userId) {
  const { data } = await adminClient().from('profiles')
    .select('id, role, full_name, phone').eq('id', userId).maybeSingle();
  return data;
}

/** Returns { user, profile } or null (after sending 401). */
export async function requireUser(req, res) {
  const user = await getAuthUser(req);
  if (!user) { fail(res, 401, 'Please sign in to continue', 'auth'); return null; }
  const profile = await getProfile(user.id);
  return { user, profile };
}

export async function requireAdmin(req, res) {
  const me = await requireUser(req, res);
  if (!me) return null;
  if (me.profile?.role !== 'admin') { fail(res, 403, 'Admin access required', 'forbidden'); return null; }
  return me;
}

export async function requireVendor(req, res) {
  const me = await requireUser(req, res);
  if (!me) return null;
  const { data: vendor } = await adminClient().from('vendors')
    .select('id, owner_id, slug, name, status, plan').eq('owner_id', me.user.id).maybeSingle();
  if (!vendor) { fail(res, 403, 'Create a store first', 'no_vendor'); return null; }
  return { ...me, vendor };
}
