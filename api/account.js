// Account-level actions. Deleting an account requires the password again.
import { wrap, readJson, getAction, ok, fail, methodNotAllowed } from './_lib/http.js';
import { adminClient, anonClient } from './_lib/supabase.js';
import { requireUser } from './_lib/auth.js';
import { rateLimit } from './_lib/rate.js';

export const config = { api: { bodyParser: false } };

async function deleteAccount(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const me = await requireUser(req, res);
  if (!me) return;
  if (!(await rateLimit(req, 'account:delete', 5, 3600, me.user.id))) {
    return fail(res, 429, 'Too many attempts. Try again later.', 'rate');
  }

  const body = await readJson(req);
  if (body.confirm !== 'DELETE MY ACCOUNT') return fail(res, 400, 'Type DELETE MY ACCOUNT to confirm', 'confirm');
  if (me.profile?.role === 'admin') {
    return fail(res, 403, 'Admin accounts are removed by another admin, not from this page', 'admin');
  }
  const password = String(body.password || '');
  if (!password) return fail(res, 400, 'Enter your password', 'password');

  const { error: authErr } = await anonClient().auth.signInWithPassword({ email: me.user.email, password });
  if (authErr) return fail(res, 400, 'That password is incorrect', 'password');

  const db = adminClient();
  for (const bucket of ['store-assets', 'product-images', 'avatars']) {
    try {
      const { data: files } = await db.storage.from(bucket).list(me.user.id, { limit: 1000 });
      if (files?.length) await db.storage.from(bucket).remove(files.map((f) => `${me.user.id}/${f.name}`));
    } catch (err) { console.warn('Storage cleanup:', err.message); }
  }

  const { error } = await db.auth.admin.deleteUser(me.user.id);
  if (error) return fail(res, 400, error.message, 'delete');
  return ok(res, { deleted: true });
}

export default wrap(async (req, res) => {
  switch (getAction(req)) {
    case 'delete-account': return deleteAccount(req, res);
    default: return fail(res, 404, 'Unknown account action', 'action');
  }
});
