// Vendor router: bank list, payout account (Paystack subaccount), payout request, BizLedger link, store deletion.
import { wrap, readJson, getAction, ok, fail, methodNotAllowed } from './_lib/http.js';
import { adminClient } from './_lib/supabase.js';
import { requireVendor } from './_lib/auth.js';
import { audit } from './_lib/audit.js';
import { createSubaccount, createTransferRecipient, initiateTransfer, listBanks } from './_lib/paystack.js';
import { rateLimit } from './_lib/rate.js';
import { emailOrder } from './_lib/email.js';
import { holdsKey, openKey, passIsGood, readPass, shareStore, checkKey, flushBizLedger, isKey, releaseListings, sealKey } from './_lib/bizledger.js';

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
    .select('business_name, status, connected_at, last_sent_at, store_secret').eq('vendor_id', vendorId).maybeSingle();
  if (error) return { available: false };
  if (!link) return { available: true, connected: false };
  const count = async (status) => (await db.from('bizledger_events').select('id', { count: 'exact', head: true })
    .eq('vendor_id', vendorId).eq('status', status)).count || 0;
  const [sent, waiting, failed, { data: problems }] = await Promise.all([count('sent'), count('pending'), count('failed'),
    db.from('bizledger_events').select('event, last_error, orders(order_number)').eq('vendor_id', vendorId).eq('status', 'failed').order('id', { ascending: false }).limit(5)]);
  const listings = async (status) => {
    const { count: n, error: missing } = await db.from('bizledger_listings').select('product_id', { count: 'exact', head: true }).eq('vendor_id', vendorId).eq('status', status);
    return missing ? 0 : n || 0;
  };
  // What buyers can see now; a deleted or unlisted product is not "in BizLedger" to the seller.
  const live = db.from('products').select('id', { count: 'exact', head: true }).eq('vendor_id', vendorId).eq('status', 'active').then((r) => r.count || 0);
  const [listed, listingsWaiting, listingsFailed, { data: refused }] = await Promise.all([live, listings('pending'), listings('failed'),
    db.from('bizledger_listings').select('product_id, last_error').eq('vendor_id', vendorId).eq('status', 'failed').limit(5)]);
  const { data: titles } = refused?.length ? await db.from('products').select('id, title').in('id', refused.map((r) => r.product_id)) : { data: [] };
  return {
    available: true, connected: true, ...link, store_secret: undefined, manage: Boolean(link.store_secret), sent, waiting, failed,
    products: { sent: Math.max(0, listed - listingsWaiting - listingsFailed), waiting: listingsWaiting, failed: listingsFailed, problems: (refused || []).map((r) => ({ title: titles?.find((t) => t.id === r.product_id)?.title, error: r.last_error })) },
    problems: (problems || []).map((p) => ({ order_number: p.orders?.order_number, event: p.event, error: p.last_error }))
  };
}

/** Called by the workspace after a product changes. Quick and silent when there is no link. */
async function bizledgerSync(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const me = await requireVendor(req, res);
  if (!me) return;
  const db = adminClient();
  const { data: link } = await db.from('bizledger_links').select('status').eq('vendor_id', me.vendor.id).maybeSingle();
  if (link?.status === 'on') await flushBizLedger(db, { vendorId: me.vendor.id, budgetMs: 8000 });
  return ok(res, { connected: Boolean(link) });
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
      vendor_id: vendorId, key_cipher: sealKey(key), business_name: checked.business, status: 'on', connected_at: new Date().toISOString(),
      store_secret: null
    });
    if (error) return fail(res, 500, 'Could not save the connection');
    // Saved first: BizLedger asks back whether this store really holds the key.
    const shared = await shareStore(key, me.vendor);
    if (shared) await db.from('bizledger_links').update({ store_secret: shared }).eq('vendor_id', vendorId);
    await audit(req, me.user.id, 'vendor.bizledger.connected', { entity: 'vendors', entityId: vendorId });
  }
  if (action === 'manage') {
    const { data: link } = await db.from('bizledger_links').select('key_cipher').eq('vendor_id', vendorId).maybeSingle();
    const shared = link && await shareStore(openKey(link.key_cipher), me.vendor);
    if (!shared) return fail(res, 502, 'BizLedger did not answer. Try again in a minute.');
    await db.from('bizledger_links').update({ store_secret: shared }).eq('vendor_id', vendorId);
    await audit(req, me.user.id, 'vendor.bizledger.manage_on', { entity: 'vendors', entityId: vendorId });
  }
  if (action === 'disconnect') {
    const { data: old } = await db.from('bizledger_links').select('key_cipher').eq('vendor_id', vendorId).maybeSingle();
    if (old) await releaseListings(old.key_cipher);
    const { error } = await db.from('bizledger_links').delete().eq('vendor_id', vendorId);
    if (error) return fail(res, 500, 'Could not disconnect');
    await db.from('bizledger_events').delete().eq('vendor_id', vendorId).in('status', ['pending', 'failed', 'skipped']);
    await db.from('bizledger_listings').delete().eq('vendor_id', vendorId);
    await audit(req, me.user.id, 'vendor.bizledger.disconnected', { entity: 'vendors', entityId: vendorId });
  }
  if (action === 'connect' || action === 'retry') {
    await db.from('bizledger_events').update({ status: 'pending', attempts: 0, next_try_at: new Date().toISOString() })
      .eq('vendor_id', vendorId).in('status', ['pending', 'failed', 'skipped']);
    await db.from('bizledger_listings').update({ status: 'pending', attempts: 0, next_try_at: new Date().toISOString() })
      .eq('vendor_id', vendorId).in('status', ['pending', 'failed']);
    await flushBizLedger(db, { vendorId, budgetMs: 8000 });
  }
  return ok(res, await bizledgerState(db, vendorId));
}

/** BizLedger asks whether a store is real and holds a key before treating it as connected. */
async function bizledgerHolds(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const { store_id, key_hash } = await readJson(req);
  if (!/^[0-9a-f-]{36}$/.test(String(store_id))) return ok(res, { holds: false });
  const { data: link, error } = await adminClient().from('bizledger_links').select('key_cipher').eq('vendor_id', store_id).maybeSingle();
  // "No" ends a seller's free plan, so trouble on our side must never sound like one.
  if (error) return fail(res, 503, 'Could not check right now', 'busy');
  return ok(res, { holds: Boolean(link) && holdsKey(link.key_cipher, key_hash) });
}

/** Opens the seller's workspace inside BizLedger. The pass proves who is asking. */
async function enterFromBizLedger(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const refused = () => fail(res, 401, 'This link has expired. Go back to BizLedger and open your store again.', 'pass');
  if (!(await rateLimit(req, 'vendor:enter', 60, 600))) return fail(res, 429, 'Too many attempts. Try again in a few minutes.', 'rate');
  const pass = readPass((await readJson(req)).pass);
  if (!pass) return refused();
  const db = adminClient();
  const { data: link } = await db.from('bizledger_links').select('store_secret, vendors(owner_id)').eq('vendor_id', pass.vendorId).maybeSingle();
  if (!link?.store_secret || !passIsGood(pass, openKey(link.store_secret))) return refused();
  // The first use takes the nonce, so a copied pass opens nothing.
  const { error: used } = await db.from('bizledger_passes').insert({ nonce: pass.nonce, expires_at: new Date(pass.expires * 1000).toISOString() });
  if (used) return refused();
  await db.from('bizledger_passes').delete().lt('expires_at', new Date(Date.now() - 600000).toISOString());

  const { data: owner } = await db.auth.admin.getUserById(link.vendors.owner_id);
  if (!owner?.user?.email) return fail(res, 500, 'Could not open your store');
  const { data: made, error } = await db.auth.admin.generateLink({ type: 'magiclink', email: owner.user.email }); // sends no email
  if (error || !made?.properties?.hashed_token) return fail(res, 500, 'Could not open your store');
  await audit(req, owner.user.id, 'vendor.bizledger.entered', { entity: 'vendors', entityId: pass.vendorId });
  return ok(res, { token_hash: made.properties.hashed_token });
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
    case 'bizledger-sync': return bizledgerSync(req, res);
    case 'bizledger-manage': return bizledger(req, res, 'manage');
    case 'bizledger-holds': return bizledgerHolds(req, res);
    case 'bizledger-enter': return enterFromBizLedger(req, res);
    case 'bizledger-retry': return bizledger(req, res, 'retry');
    case 'delete-store': return deleteStore(req, res);
    default: return fail(res, 404, 'Unknown vendor action', 'action');
  }
});
