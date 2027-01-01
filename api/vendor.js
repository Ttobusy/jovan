// Vendor router: bank list, payout account (Paystack subaccount), payout request, BizLedger link, store deletion.
import { wrap, readJson, getAction, ok, fail, methodNotAllowed } from './_lib/http.js';
import { adminClient } from './_lib/supabase.js';
import { requireVendor } from './_lib/auth.js';
import { audit } from './_lib/audit.js';
import { createSubaccount, createTransferRecipient, initiateTransfer, listBanks } from './_lib/paystack.js';
import { rateLimit } from './_lib/rate.js';
import { emailOrder } from './_lib/email.js';
import { checkKey, flushBizLedger, isKey, sealKey } from './_lib/bizledger.js';

export const config = { api: { bodyParser: false } };

async function banks(req, res) {
  const me = await requireVendor(req, res);
  if (!me) return;
  const data = await listBanks();
  return ok(res, { banks: (data || []).map((b) => ({ name: b.name, code: b.code, slug: b.slug })) });
}

async function createVendorSubaccount(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const me = await requireVendor(req, res);
  if (!me) return;
  if (!(await rateLimit(req, 'vendor:subaccount', 10, 3600, me.user.id))) {
    return fail(res, 429, 'Too many attempts. Try again later.', 'rate');
  }
  if (me.vendor.paystack_subaccount_code) {
    return fail(res, 409, 'Your payout account is already set. Contact support to change it.', 'exists');
  }

  const body = await readJson(req);
  const accountNumber = String(body.account_number || '').trim();
  const bankCode = String(body.bank_code || '').trim();
  const bankName = String(body.bank_name || '').trim().slice(0, 80);
  const accountName = String(body.account_name || '').trim().slice(0, 100);
  if (!/^\d{10}$/.test(accountNumber)) return fail(res, 400, 'Enter a valid 10-digit account number', 'account');
  if (!bankCode) return fail(res, 400, 'Choose your bank', 'bank');
  if (accountName.length < 2) return fail(res, 400, 'Enter the account name', 'name');

  const sub = await createSubaccount({
    businessName: me.vendor.name, bankCode, accountNumber, percentageCharge: 0
  });

  const recipient = await createTransferRecipient({ name: accountName, accountNumber, bankCode });

  const db = adminClient();
  const { error } = await db.from('vendors').update({ paystack_subaccount_code: sub.subaccount_code }).eq('id', me.vendor.id);
  if (error) return fail(res, 500, 'Could not save your payout account');
  await db.from('vendor_payout_accounts').upsert({
    vendor_id: me.vendor.id,
    bank_name: bankName || 'Bank',
    account_last4: accountNumber.slice(-4),
    account_name: accountName,
    paystack_recipient_code: recipient.recipient_code
  });
  await audit(req, me.user.id, 'vendor.payout_account.created', { entity: 'vendors', entityId: me.vendor.id, after: { bank: bankName, last4: accountNumber.slice(-4) } });
  return ok(res, { saved: true, last4: accountNumber.slice(-4) });
}

async function requestPayout(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const me = await requireVendor(req, res);
  if (!me) return;
  if ((process.env.JOVAN_PAYOUT_MODE || 'split') !== 'hold') {
    return fail(res, 409, 'In split mode Paystack settles your share at checkout. There is nothing to request.', 'split_mode');
  }
  const db = adminClient();
  const { data: account } = await db.from('vendor_payout_accounts').select('paystack_recipient_code').eq('vendor_id', me.vendor.id).maybeSingle();
  if (!account?.paystack_recipient_code) return fail(res, 409, 'Add your payout account first', 'no_account');
  const { data: pending } = await db.from('payouts').select('id, amount_kobo').eq('vendor_id', me.vendor.id).eq('status', 'pending');
  const total = (pending || []).reduce((n, p) => n + Number(p.amount_kobo), 0);
  if (!total) return fail(res, 409, 'No payout is due yet', 'nothing_due');

  const ref = `JVP${Date.now().toString(36).toUpperCase()}`;
  const transfer = await initiateTransfer({ amountKobo: total, recipient: account.paystack_recipient_code, reason: 'JOVAN vendor payout', reference: ref });
  await db.from('payouts').update({ status: 'processing', paystack_transfer_code: transfer.transfer_code })
    .in('id', pending.map((p) => p.id));
  await audit(req, me.user.id, 'vendor.payout.requested', { entity: 'payouts', entityId: pending[0].id, after: { total, reference: ref } });
  return ok(res, { requested: true, amount_kobo: total });
}

async function confirmTransfer(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const me = await requireVendor(req, res);
  if (!me) return;
  if (!(await rateLimit(req, 'vendor:confirm-transfer', 30, 3600, me.user.id))) {
    return fail(res, 429, 'Too many confirmations. Try again later.', 'rate');
  }
  const body = await readJson(req);
  if (!/^[0-9a-f-]{36}$/i.test(String(body.order_id || ''))) return fail(res, 400, 'Invalid order', 'order');

  const { error } = await adminClient().rpc('confirm_manual_payment', {
    p_order_id: body.order_id, p_actor: me.user.id,
    p_note: body.note ? String(body.note).slice(0, 300) : null
  });
  if (error) return fail(res, 400, error.message, 'confirm');
  await audit(req, me.user.id, 'vendor.transfer.confirmed', { entity: 'orders', entityId: body.order_id });
  await emailOrder(adminClient(), body.order_id, 'Payment confirmed', 'Thank you - the store confirmed your transfer payment.');
  await flushBizLedger(adminClient());
  return ok(res, { confirmed: true });
}

async function submitCommission(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const me = await requireVendor(req, res);
  if (!me) return;
  if (!(await rateLimit(req, 'vendor:commission', 10, 3600, me.user.id))) {
    return fail(res, 429, 'Too many submissions. Try again later.', 'rate');
  }
  const body = await readJson(req);
  const ids = [...new Set(Array.isArray(body.charge_ids) ? body.charge_ids : [])]
    .filter((x) => /^[0-9a-f-]{36}$/i.test(String(x))).slice(0, 50);
  if (!ids.length) return fail(res, 400, 'Select at least one commission charge', 'charges');
  const reference = String(body.reference || '').trim().slice(0, 100);
  if (reference.length < 3) return fail(res, 400, 'Enter the transfer reference', 'reference');
  const proofPath = String(body.proof_path || '').trim().slice(0, 500);
  if (!proofPath.startsWith(`${me.user.id}/`)) return fail(res, 400, 'Upload the transfer screenshot', 'proof');

  const db = adminClient();
  const { data, error } = await db.from('commission_charges').update({
    submitted_at: new Date().toISOString(),
    submitted_reference: reference,
    submitted_note: body.note ? String(body.note).slice(0, 300) : null,
    submitted_proof_path: proofPath
  }).in('id', ids).eq('vendor_id', me.vendor.id).eq('status', 'due').select('id');
  if (error) return fail(res, 400, error.message, 'charges');
  if (!data?.length) return fail(res, 400, 'No due commission matched those charges', 'charges');

  await audit(req, me.user.id, 'vendor.commission.submitted', { entity: 'commission_charges', entityId: data.map((d) => d.id).join(',') });
  return ok(res, { submitted: data.length });
}

/** What the seller sees in Settings. The key itself never goes back to a browser. */
async function bizledgerState(db, vendorId) {
  const { data: link, error } = await db.from('bizledger_links')
    .select('business_name, status, connected_at, last_sent_at').eq('vendor_id', vendorId).maybeSingle();
  if (error) return { available: false };
  if (!link) return { available: true, connected: false };
  const count = async (status) => (await db.from('bizledger_events').select('id', { count: 'exact', head: true })
    .eq('vendor_id', vendorId).eq('status', status)).count || 0;
  const [sent, waiting, failed, { data: problems }] = await Promise.all([count('sent'), count('pending'), count('failed'),
    db.from('bizledger_events').select('event, last_error, orders(order_number)').eq('vendor_id', vendorId).eq('status', 'failed').order('id', { ascending: false }).limit(5)]);
  return {
    available: true, connected: true, ...link, sent, waiting, failed,
    problems: (problems || []).map((p) => ({ order_number: p.orders?.order_number, event: p.event, error: p.last_error }))
  };
}

async function bizledger(req, res, action) {
  if (req.method !== (action === 'status' ? 'GET' : 'POST')) return methodNotAllowed(res, [action === 'status' ? 'GET' : 'POST']);
  const me = await requireVendor(req, res);
  if (!me) return;
  const db = adminClient();
  const vendorId = me.vendor.id;
  if (action !== 'status') {
    if (!(await rateLimit(req, 'vendor:bizledger', 20, 3600, me.user.id))) return fail(res, 429, 'Too many attempts. Try again later.', 'rate');
    if (!(await bizledgerState(db, vendorId)).available) return fail(res, 503, 'The BizLedger link is not switched on yet.', 'not_ready');
  }
  if (action === 'connect') {
    const key = String((await readJson(req)).key || '').trim();
    if (!isKey(key)) return fail(res, 400, 'That is not a BizLedger key. It starts with bl_', 'key');
    const checked = await checkKey(key);
    if (checked.error) return fail(res, 400, checked.error, 'key');
    const { error } = await db.from('bizledger_links').upsert({
      vendor_id: vendorId, key_cipher: sealKey(key), business_name: checked.business, status: 'on', connected_at: new Date().toISOString()
    });
    if (error) return fail(res, 500, 'Could not save the connection');
    await audit(req, me.user.id, 'vendor.bizledger.connected', { entity: 'vendors', entityId: vendorId });
  }
  if (action === 'disconnect') {
    const { error } = await db.from('bizledger_links').delete().eq('vendor_id', vendorId);
    if (error) return fail(res, 500, 'Could not disconnect');
    await db.from('bizledger_events').delete().eq('vendor_id', vendorId).in('status', ['pending', 'failed', 'skipped']);
    await audit(req, me.user.id, 'vendor.bizledger.disconnected', { entity: 'vendors', entityId: vendorId });
  }
  if (action === 'connect' || action === 'retry') {
    await db.from('bizledger_events').update({ status: 'pending', attempts: 0, next_try_at: new Date().toISOString() })
      .eq('vendor_id', vendorId).in('status', ['pending', 'failed', 'skipped']);
    await flushBizLedger(db, { vendorId, budgetMs: 8000 });
  }
  return ok(res, await bizledgerState(db, vendorId));
}

async function deleteStore(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const me = await requireVendor(req, res);
  if (!me) return;
  if (!(await rateLimit(req, 'vendor:delete', 5, 3600, me.user.id))) {
    return fail(res, 429, 'Too many attempts. Try again later.', 'rate');
  }
  const body = await readJson(req);
  if (body.confirm !== 'DELETE MY STORE') {
    return fail(res, 400, 'Type DELETE MY STORE to confirm', 'confirm');
  }

  const db = adminClient();
  // Best-effort media cleanup, then the vendor row (cascades catalog, AI, plans).
  for (const bucket of ['store-assets', 'product-images', 'avatars']) {
    try {
      const { data: files } = await db.storage.from(bucket).list(me.user.id, { limit: 1000 });
      if (files?.length) {
        await db.storage.from(bucket).remove(files.map((f) => `${me.user.id}/${f.name}`));
      }
    } catch (err) { console.warn('Storage cleanup:', err.message); }
  }

  const { error } = await db.from('vendors').delete().eq('id', me.vendor.id);
  if (error) return fail(res, 500, 'Could not delete your store');
  await db.from('profiles').update({ role: 'customer' }).eq('id', me.user.id);
  await audit(req, me.user.id, 'vendor.store.deleted', { entity: 'vendors', entityId: me.vendor.id });
  return ok(res, { deleted: true });
}

export default wrap(async (req, res) => {
  switch (getAction(req)) {
    case 'banks': return banks(req, res);
    case 'create-subaccount': return createVendorSubaccount(req, res);
    case 'request-payout': return requestPayout(req, res);
    case 'confirm-transfer': return confirmTransfer(req, res);
    case 'submit-commission': return submitCommission(req, res);
    case 'bizledger-status': return bizledger(req, res, 'status');
    case 'bizledger-connect': return bizledger(req, res, 'connect');
    case 'bizledger-disconnect': return bizledger(req, res, 'disconnect');
    case 'bizledger-retry': return bizledger(req, res, 'retry');
    case 'delete-store': return deleteStore(req, res);
    default: return fail(res, 404, 'Unknown vendor action', 'action');
  }
});
