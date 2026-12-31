// Account-level actions. Deleting an account requires the password again.
import { wrap, readJson, getAction, ok, fail, methodNotAllowed } from './_lib/http.js';
import { adminClient, anonClient } from './_lib/supabase.js';
import { requireUser } from './_lib/auth.js';
import { rateLimit } from './_lib/rate.js';
import { proofCode } from '../js/proof-code.js';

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

async function requestBundle(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const me = await requireUser(req, res);
  if (!me) return;
  if (!(await rateLimit(req, 'account:bundle', 10, 3600, me.user.id))) {
    return fail(res, 429, 'Too many requests. Try again later.', 'rate');
  }
  const body = await readJson(req);
  const plan = ['pro', 'featured'].includes(body.plan) ? body.plan : null;
  if (!plan) return fail(res, 400, 'Choose a bundle', 'plan');

  const db = adminClient();
  const { data: existing } = await db.from('subscriptions')
    .select('id, status').eq('account_id', me.user.id).in('status', ['active', 'pending']).limit(1);
  if (existing?.length) {
    return fail(res, 409, existing[0].status === 'active' ? 'You already have an active bundle.' : 'Your bundle request is already waiting for JOVAN.', 'exists');
  }

  // Every benefit belongs to a store, so do not take money from an account without one.
  const { data: shop } = await db.from('vendors').select('id').eq('owner_id', me.user.id).limit(1);
  if (!shop?.length) return fail(res, 409, 'Open your store first. Every bundle benefit works on a store.', 'store');

  const { data: setting } = await db.from('platform_settings').select('value').eq('key', 'pricing').maybeSingle();
  const planData = setting?.value?.plans?.[plan];
  const amount = Number(planData?.price_kobo || 0);
  if (!amount) return fail(res, 409, 'This bundle has no price set. Contact support.', 'price');
  const benefits = Array.isArray(planData?.includes) ? planData.includes : [];

  const { data: sub, error } = await db.from('subscriptions').insert({
    account_id: me.user.id, plan, status: 'pending', amount_kobo: amount,
    benefits, current_period_start: new Date().toISOString(),
    current_period_end: new Date().toISOString()
  }).select('id, plan, amount_kobo').single();
  if (error) return fail(res, 400, error.message, 'bundle');
  return ok(res, { subscription: sub, payment_code: proofCode('bundle', sub.id) });
}

async function submitBundlePayment(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const me = await requireUser(req, res);
  if (!me) return;
  if (!(await rateLimit(req, 'account:bundle-pay', 10, 3600, me.user.id))) {
    return fail(res, 429, 'Too many submissions. Try again later.', 'rate');
  }
  const body = await readJson(req);
  if (!/^[0-9a-f-]{36}$/i.test(String(body.subscription_id || ''))) return fail(res, 400, 'Invalid bundle', 'bundle');
  const reference = String(body.reference || '').trim().slice(0, 100);
  if (reference.length < 3) return fail(res, 400, 'Enter the transfer reference', 'reference');

  const db = adminClient();
  const { data: sub } = await db.from('subscriptions')
    .select('id, account_id, status, plan, payment_code').eq('id', body.subscription_id).eq('account_id', me.user.id).maybeSingle();
  if (!sub) return fail(res, 404, 'Bundle request not found', 'bundle');
  if (sub.status !== 'pending') return fail(res, 409, 'This bundle is not waiting for payment', 'status');

  const proofPath = String(body.proof_path || '').trim().slice(0, 500);
  if (!proofPath.startsWith(`${me.user.id}/`)) return fail(res, 400, 'Upload the transfer screenshot', 'proof');
  const amountSent = Number.isInteger(body.amount_kobo) && body.amount_kobo > 0 ? body.amount_kobo : null;
  if (!amountSent) return fail(res, 400, 'Enter the amount you sent', 'amount');

  // Worked out from the request's own ID; a code already given out is kept.
  const code = sub.payment_code || proofCode('bundle', sub.id);

  const { error } = await db.from('subscriptions').update({
    submitted_at: new Date().toISOString(),
    submitted_reference: reference,
    submitted_note: body.note ? String(body.note).slice(0, 300) : null,
    submitted_proof_path: proofPath,
    submitted_amount_kobo: amountSent,
    payment_code: code
  }).eq('id', sub.id);
  if (error) return fail(res, 400, error.message, 'bundle');

  const { data: admins } = await db.from('profiles').select('id').eq('role', 'admin');
  for (const a of admins || []) {
    await db.rpc('send_notification', {
      p_user: a.id, p_kind: 'bundle', p_title: 'Bundle payment submitted',
      p_body: `A ${sub.plan} bundle payment needs checking.`,
      p_data: { subscription_id: sub.id }
    });
  }
  return ok(res, { submitted: true, payment_code: code });
}

export default wrap(async (req, res) => {
  switch (getAction(req)) {
    case 'delete-account': return deleteAccount(req, res);
    case 'request-bundle': return requestBundle(req, res);
    case 'submit-bundle-payment': return submitBundlePayment(req, res);
    default: return fail(res, 404, 'Unknown account action', 'action');
  }
});
