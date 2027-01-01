// Payments router: initiate, verify, webhook, release.
// POST /api/payments?action=initiate   (customer, JSON)
// GET  /api/payments?action=verify&reference=...  (customer)
// POST /api/payments/webhook          (Paystack, raw body + signature)
// GET  /api/cron/release              (Vercel cron with CRON_SECRET)
import crypto from 'node:crypto';
import { wrap, readJson, readRawBody, getAction, getQuery, ok, fail, methodNotAllowed } from './_lib/http.js';
import { adminClient } from './_lib/supabase.js';
import { requireUser } from './_lib/auth.js';
import { initializeTransaction, verifyTransaction, verifySignature } from './_lib/paystack.js';
import { rateLimit } from './_lib/rate.js';
import { emailOrder } from './_lib/email.js';
import { quoteTotals, discountProblem } from './_lib/quote.js';
import { flushBizLedger } from './_lib/bizledger.js';
import { proofCode } from '../js/proof-code.js';

export const config = { api: { bodyParser: false } };

const SITE = () => (process.env.JOVAN_SITE_URL || '').replace(/\/$/, '');

function newReference() {
  return `JV${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

async function initiate(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const me = await requireUser(req, res);
  if (!me) return;
  if (!(await rateLimit(req, 'payments:initiate', 10, 60, me.user.id))) {
    return fail(res, 429, 'Too many attempts. Wait a minute and try again.', 'rate');
  }
  if (process.env.JOVAN_PAYMENTS_ENABLED !== 'true') {
    return fail(res, 503, 'Online payments are not enabled yet. Please contact the store.', 'payments_disabled');
  }

  const body = await readJson(req);
  const items = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
  if (!items.length) return fail(res, 400, 'Your cart is empty', 'items');
  for (const item of items) {
    if (!item?.product_id || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
      return fail(res, 400, 'Invalid cart item', 'items');
    }
  }
  const address = body.address && typeof body.address === 'object' ? body.address : null;
  if (!address?.street || !address?.city || !address?.state) {
    return fail(res, 400, 'Delivery address (street, city, state) is required', 'address');
  }

  const db = adminClient();

  // Only stores that accept card payments can be in a card checkout.
  const { data: prods } = await db.from('products').select('vendor_id').in('id', items.map((i) => i.product_id));
  const ids = [...new Set((prods || []).map((p) => p.vendor_id))];
  const { data: accepting } = await db.from('vendors').select('id, accept_card').in('id', ids);
  if ((accepting || []).some((v) => v.accept_card === false)) {
    return fail(res, 409, 'A store in this order does not accept card payments.', 'card_not_accepted');
  }

  const { data: order, error } = await db.rpc('place_order', {
    p_customer_id: me.user.id,
    p_email: me.user.email,
    p_name: body.name || me.profile?.full_name || '',
    p_phone: body.phone || me.profile?.phone || '',
    p_address: address,
    p_items: items.map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
    p_discount_code: body.discount_code || null,
    p_notes: body.notes ? String(body.notes).slice(0, 500) : null
  });
  if (error) return fail(res, 400, error.message, 'order');

  if (Number(order.total_kobo) <= 0) {
    await db.rpc('cancel_unpaid_order', { p_order_id: order.id, p_reason: 'nothing to pay' });
    return fail(res, 400, 'This order has nothing to pay.', 'total');
  }

  const { data: lines, error: lineErr } = await db.from('order_items')
    .select('vendor_id, vendor_net_kobo').eq('order_id', order.id);
  if (lineErr) return fail(res, 500, 'Could not read order lines');

  const byVendor = {};
  for (const line of lines || []) byVendor[line.vendor_id] = (byVendor[line.vendor_id] || 0) + Number(line.vendor_net_kobo);
  const vendorIds = Object.keys(byVendor);
  const { data: vendors } = await db.from('vendors')
    .select('id, name, paystack_subaccount_code').in('id', vendorIds);

  if (!vendors || vendors.length !== vendorIds.length) {
    await db.rpc('cancel_unpaid_order', { p_order_id: order.id, p_reason: 'store unavailable' });
    return fail(res, 409, 'A store in this order is no longer available.', 'store_not_ready');
  }

  const missing = vendors.filter((v) => !v.paystack_subaccount_code).map((v) => v.name);
  if (missing.length) {
    // Cancel the just-created order and give the stock back.
    await db.rpc('cancel_unpaid_order', { p_order_id: order.id, p_reason: 'store not ready for online payment' });
    return fail(res, 409, `This store cannot accept online payment yet: ${missing.join(', ')}`, 'store_not_ready');
  }

  const reference = newReference();
  const { error: refErr } = await db.from('orders').update({ paystack_reference: reference }).eq('id', order.id);
  if (refErr) return fail(res, 500, 'Could not prepare payment');
  await db.from('payments').insert({ order_id: order.id, reference, amount_kobo: order.total_kobo });

  const subaccounts = vendorIds.map((id) => {
    const v = vendors.find((x) => x.id === id);
    return { subaccount: v.paystack_subaccount_code, share: Math.floor((byVendor[id] / order.total_kobo) * 10000) / 100 };
  });
  const used = subaccounts.reduce((n, s) => n + s.share, 0);
  if (used > 100) return fail(res, 500, 'Could not split this payment');

  try {
    const tx = await initializeTransaction({
      email: me.user.email,
      amountKobo: order.total_kobo,
      reference,
      callbackUrl: `${SITE()}/checkout.html?reference=${encodeURIComponent(reference)}&status=return`,
      metadata: { order_id: order.id, order_number: order.order_number, customer_id: me.user.id },
      splitCode: process.env.JOVAN_SPLIT_CODE || undefined,
      split: process.env.JOVAN_SPLIT_CODE ? undefined : {
        type: 'percentage',
        currency: 'NGN',
        bearer_type: 'account',
        subaccounts
      }
    });
    await emailOrder(db, order.id, 'Order received', 'Your order is saved. Complete the payment on Paystack to confirm it.');
    return ok(res, {
      order_id: order.id, order_number: order.order_number,
      reference, authorization_url: tx.authorization_url, access_code: tx.access_code
    });
  } catch (err) {
    await db.from('payments').update({ status: 'failed', gateway_response: String(err.message).slice(0, 300) }).eq('reference', reference);
    return fail(res, 502, 'Payment could not start. Nothing was charged; please try again.', 'paystack');
  }
}

async function verify(req, res) {
  const me = await requireUser(req, res);
  if (!me) return;
  if (!(await rateLimit(req, 'payments:verify', 60, 60, me.user.id))) {
    return fail(res, 429, 'Too many checks. Wait a moment.', 'rate');
  }

  let reference = getQuery(req, 'reference');
  if (!reference && req.method === 'POST') reference = (await readJson(req)).reference;
  if (!reference) return fail(res, 400, 'Reference is required', 'reference');

  const db = adminClient();
  const { data: order } = await db.from('orders')
    .select('id, order_number, customer_id, total_kobo, payment_status, status')
    .eq('paystack_reference', reference).maybeSingle();
  if (!order) return fail(res, 404, 'Order not found', 'not_found');
  if (order.customer_id !== me.user.id && me.profile?.role !== 'admin') {
    return fail(res, 403, 'This order is not yours', 'forbidden');
  }
  if (order.payment_status === 'success') {
    return ok(res, { order_id: order.id, order_number: order.order_number, status: 'success' });
  }

  const tx = await verifyTransaction(reference);
  if (tx.status !== 'success') {
    return ok(res, { order_id: order.id, order_number: order.order_number, status: tx.status });
  }
  if (Number(tx.amount) !== Number(order.total_kobo)) {
    return fail(res, 409, 'The amount paid does not match this order. Contact support.', 'amount_mismatch');
  }

  const { error } = await db.rpc('confirm_payment', {
    p_event_key: `verify:${tx.id}`,
    p_reference: reference,
    p_amount_kobo: Number(tx.amount),
    p_channel: tx.channel || null,
    p_gateway_response: tx.gateway_response || null,
    p_paid_at: tx.paid_at || null,
    p_raw: { id: tx.id, reference: tx.reference, amount: tx.amount, channel: tx.channel, status: tx.status, paid_at: tx.paid_at }
  });
  if (error) return fail(res, 500, 'Payment verification failed. Support has been notified.', 'confirm');

  await emailOrder(db, order.id, 'Payment confirmed', 'Thank you - your payment was confirmed.');
  await flushBizLedger(db);
  return ok(res, { order_id: order.id, order_number: order.order_number, status: 'success' });
}

async function webhook(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const raw = await readRawBody(req);
  const signature = req.headers['x-paystack-signature'];
  if (!verifySignature(raw, signature)) return fail(res, 401, 'Invalid signature', 'signature');

  let event;
  try { event = JSON.parse(raw); } catch { return ok(res, { received: true }); }

  const db = adminClient();
  try {
    if (event.event === 'charge.success') {
      const d = event.data || {};
      const { error } = await db.rpc('confirm_payment', {
        p_event_key: `charge.success:${d.id}`,
        p_reference: d.reference,
        p_amount_kobo: Number(d.amount),
        p_channel: d.channel || null,
        p_gateway_response: d.gateway_response || null,
        p_paid_at: d.paid_at || null,
        p_raw: { id: d.id, reference: d.reference, amount: d.amount, channel: d.channel, status: d.status }
      });
      if (error) console.error('Webhook confirm_payment:', error.message);
      else {
        const { data: paid } = await db.from('orders').select('id').eq('paystack_reference', d.reference).maybeSingle();
        if (paid) await emailOrder(db, paid.id, 'Payment confirmed', 'Thank you - your payment was confirmed.');
        await flushBizLedger(db);
      }
    } else if (event.event === 'transfer.success' || event.event === 'transfer.failed' || event.event === 'transfer.reversed') {
      const d = event.data || {};
      const status = event.event === 'transfer.success' ? 'paid' : event.event === 'transfer.reversed' ? 'reversed' : 'failed';
      await db.from('payouts').update({ status, processed_at: new Date().toISOString(), failure_reason: status === 'failed' ? d.reason || 'Transfer failed' : null })
        .eq('paystack_transfer_code', d.transfer_code);
    }
  } catch (err) {
    console.error('Webhook handler:', err.message);
  }
  // Paystack retries non-2xx. We always acknowledge verified events.
  return ok(res, { received: true });
}

async function initiateManual(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const me = await requireUser(req, res);
  if (!me) return;
  if (!(await rateLimit(req, 'payments:manual', 10, 60, me.user.id))) {
    return fail(res, 429, 'Too many attempts. Wait a minute and try again.', 'rate');
  }

  const body = await readJson(req);
  const items = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
  if (!items.length) return fail(res, 400, 'Your cart is empty', 'items');
  for (const item of items) {
    if (!item?.product_id || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
      return fail(res, 400, 'Invalid cart item', 'items');
    }
  }
  const address = body.address && typeof body.address === 'object' ? body.address : null;
  if (!address?.street || !address?.city || !address?.state) {
    return fail(res, 400, 'Delivery address (street, city, state) is required', 'address');
  }

  const db = adminClient();
  const { data: order, error } = await db.rpc('place_order', {
    p_customer_id: me.user.id,
    p_email: me.user.email,
    p_name: body.name || me.profile?.full_name || '',
    p_phone: body.phone || me.profile?.phone || '',
    p_address: address,
    p_items: items.map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
    p_discount_code: body.discount_code || null,
    p_notes: body.notes ? String(body.notes).slice(0, 500) : null
  });
  if (error) return fail(res, 400, error.message, 'order');
  if (Number(order.total_kobo) <= 0) {
    await db.rpc('cancel_unpaid_order', { p_order_id: order.id, p_reason: 'nothing to pay' });
    return fail(res, 400, 'This order has nothing to pay.', 'total');
  }

  await db.from('orders').update({ payment_method: 'manual_transfer' }).eq('id', order.id);
  await db.from('payments').insert({
    order_id: order.id, provider: 'opay_manual', reference: 'MAN-' + order.order_number,
    amount_kobo: order.total_kobo, status: 'pending'
  });
  await emailOrder(db, order.id, 'Order received - transfer instructions',
    'Transfer the exact total to Opay 08144438584 (JOVAN), then submit your sender name and transfer reference on your order page.');
  return ok(res, { order_id: order.id, order_number: order.order_number, total_kobo: order.total_kobo });
}

async function submitTransfer(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const me = await requireUser(req, res);
  if (!me) return;
  if (!(await rateLimit(req, 'payments:submit', 10, 3600, me.user.id))) {
    return fail(res, 429, 'Too many submissions. Try again later.', 'rate');
  }
  const body = await readJson(req);
  if (!/^[0-9a-f-]{36}$/i.test(String(body.order_id || ''))) return fail(res, 400, 'Invalid order', 'order');

  const db = adminClient();
  const { error } = await db.rpc('submit_manual_payment', {
    p_order_id: body.order_id,
    p_customer_id: me.user.id,
    p_sender_name: String(body.sender_name || ''),
    p_transfer_reference: String(body.transfer_reference || ''),
    p_note: body.note ? String(body.note).slice(0, 500) : null
  });
  if (error) return fail(res, 400, error.message, 'transfer');
  return ok(res, { submitted: true });
}

// What the order will cost, before it exists. Reads only.
async function quote(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const me = await requireUser(req, res);
  if (!me) return;
  if (!(await rateLimit(req, 'payments:quote', 40, 60, me.user.id))) {
    return fail(res, 429, 'Too many checks. Wait a moment.', 'rate');
  }
  const body = await readJson(req);
  const items = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
  if (!items.length || items.some((i) => !i?.product_id || !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 99)) {
    return fail(res, 400, 'Invalid cart item', 'items');
  }
  const db = adminClient();
  const { data: products, error } = await db.from('products').select('id, vendor_id, title, price_kobo, stock, status').in('id', items.map((i) => i.product_id));
  if (error) return fail(res, 500, 'Could not read the prices');
  const problems = [];
  const lines = [];
  for (const i of items) {
    const p = (products || []).find((x) => x.id === i.product_id && x.status === 'active');
    if (!p) { problems.push({ product_id: i.product_id, message: 'No longer available' }); continue; }
    if (p.stock < i.quantity) problems.push({ product_id: p.id, message: p.stock > 0 ? `Only ${p.stock} left` : 'Sold out' });
    lines.push({ product_id: p.id, vendor_id: p.vendor_id, title: p.title, price_kobo: Number(p.price_kobo), quantity: i.quantity });
  }
  const vendorIds = [...new Set(lines.map((l) => l.vendor_id))];
  const { data: vendors } = await db.from('vendors').select('id, delivery_fee_kobo, free_delivery_threshold_kobo').in('id', vendorIds);

  let discount = null;
  let discountMessage = '';
  const code = String(body.discount_code || '').trim().toUpperCase().slice(0, 40);
  if (code) {
    // Guessing codes is slower than checking a cart.
    if (!(await rateLimit(req, 'payments:discount', 10, 300, me.user.id))) discountMessage = 'Too many codes tried. Wait a few minutes.';
    else {
      const { data: row } = await db.from('discount_codes').select('kind, value, vendor_id, active, starts_at, ends_at, max_uses, uses').eq('code', code).maybeSingle();
      discountMessage = discountProblem(row, vendorIds);
      if (!discountMessage) discount = row;
    }
  }
  return ok(res, {
    lines: lines.map(({ product_id, price_kobo, quantity }) => ({ product_id, price_kobo, quantity })), problems,
    ...quoteTotals({ lines, vendors: vendors || [], discount }), discount_ok: Boolean(discount), discount_message: discountMessage
  });
}

async function initiateVendorDirect(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const me = await requireUser(req, res);
  if (!me) return;
  if (!(await rateLimit(req, 'payments:vendor-direct', 10, 60, me.user.id))) {
    return fail(res, 429, 'Too many attempts. Wait a minute and try again.', 'rate');
  }

  const body = await readJson(req);
  const items = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
  if (!items.length) return fail(res, 400, 'Your cart is empty', 'items');
  for (const item of items) {
    if (!item?.product_id || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
      return fail(res, 400, 'Invalid cart item', 'items');
    }
  }
  const address = body.address && typeof body.address === 'object' ? body.address : null;
  if (!address?.street || !address?.city || !address?.state) {
    return fail(res, 400, 'Delivery address (street, city, state) is required', 'address');
  }

  const db = adminClient();
  const { data: prods } = await db.from('products').select('id, vendor_id').in('id', items.map((i) => i.product_id));
  const vendorIds = [...new Set((prods || []).map((p) => p.vendor_id))];
  if (vendorIds.length !== 1) {
    return fail(res, 400, 'Direct payment works only when the cart is from one store.', 'multi_vendor');
  }
  const vendorId = vendorIds[0];
  const { data: vendor } = await db.from('vendors').select('id, name, status, accept_transfer').eq('id', vendorId).maybeSingle();
  if (!vendor || vendor.status !== 'published') return fail(res, 409, 'This store is not open right now.', 'store');
  if (vendor.accept_transfer === false) return fail(res, 409, 'This store is not accepting direct transfers.', 'transfer_off');
  const { data: acct } = await db.from('vendor_payment_accounts').select('*')
    .eq('vendor_id', vendorId).eq('active', true).maybeSingle();
  if (!acct) return fail(res, 409, 'This store has not added a payment account yet.', 'no_account');

  const { data: order, error } = await db.rpc('place_order', {
    p_customer_id: me.user.id,
    p_email: me.user.email,
    p_name: body.name || me.profile?.full_name || '',
    p_phone: body.phone || me.profile?.phone || '',
    p_address: address,
    p_items: items.map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
    p_discount_code: body.discount_code || null,
    p_notes: body.notes ? String(body.notes).slice(0, 500) : null
  });
  if (error) return fail(res, 400, error.message, 'order');
  if (Number(order.total_kobo) <= 0) {
    await db.rpc('cancel_unpaid_order', { p_order_id: order.id, p_reason: 'nothing to pay' });
    return fail(res, 400, 'This order has nothing to pay.', 'total');
  }

  const dueAt = new Date(Date.now() + acct.hold_minutes * 60000).toISOString();
  const snapshot = {
    bank_name: acct.bank_name, account_number: acct.account_number, account_name: acct.account_name,
    instructions: acct.instructions, hold_minutes: acct.hold_minutes, payment_link: acct.payment_link || null
  };
  await db.from('orders').update({
    payment_method: 'vendor_direct', payment_due_at: dueAt, vendor_payment_snapshot: snapshot
  }).eq('id', order.id);
  await db.from('payments').insert({
    order_id: order.id, provider: 'vendor_direct', reference: 'VD-' + order.order_number,
    amount_kobo: order.total_kobo, status: 'pending'
  });
  await emailOrder(db, order.id, 'Order received - pay the store directly',
    `Transfer the exact total to ${acct.bank_name} ${acct.account_number} (${acct.account_name}) within ${acct.hold_minutes} minutes, with ${proofCode('order', order.id)} in the narration. Then upload your proof and reference on the order page.`);
  return ok(res, {
    order_id: order.id, order_number: order.order_number, total_kobo: order.total_kobo,
    proof_code: proofCode('order', order.id), payment_due_at: dueAt, account: snapshot
  });
}

async function submitVendorTransfer(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const me = await requireUser(req, res);
  if (!me) return;
  if (!(await rateLimit(req, 'payments:vendor-submit', 10, 3600, me.user.id))) {
    return fail(res, 429, 'Too many submissions. Try again later.', 'rate');
  }
  const body = await readJson(req);
  if (!/^[0-9a-f-]{36}$/i.test(String(body.order_id || ''))) return fail(res, 400, 'Invalid order', 'order');

  const db = adminClient();
  const { data: order } = await db.from('orders')
    .select('id, customer_id, status, payment_status, payment_method, payment_due_at').eq('id', body.order_id).maybeSingle();
  if (!order || order.customer_id !== me.user.id) return fail(res, 404, 'Order not found', 'order');
  if (order.status === 'cancelled') {
    return fail(res, 409, 'This order was cancelled because no proof arrived in time. If you paid, contact JOVAN support with your proof code.', 'cancelled');
  }
  // The proof must be a file this buyer uploaded for this order.
  if (!String(body.proof_path || '').startsWith(`${me.user.id}/${order.id}/`)) return fail(res, 400, 'Upload your payment proof', 'proof');
  if (order.payment_method === 'vendor_direct' && order.payment_status === 'pending' && order.payment_due_at) {
    // Someone who paid in time but was slow to upload can still send proof for a day.
    const late = Date.now() - new Date(order.payment_due_at).getTime();
    if (late > 86400000) return fail(res, 409, 'It is more than a day past the payment time. If you paid, contact JOVAN support with your proof code.', 'late');
    if (late > -60000 && String(body.reference || '').trim().length > 2 && String(body.sender_name || '').trim().length > 1) {
      await db.from('orders').update({ payment_due_at: new Date(Date.now() + 300000).toISOString() }).eq('id', order.id).eq('payment_status', 'pending');
    }
  }

  const { error } = await db.rpc('submit_vendor_transfer', {
    p_order_id: body.order_id,
    p_customer_id: me.user.id,
    p_sender_name: String(body.sender_name || ''),
    p_reference: String(body.reference || ''),
    p_proof_path: String(body.proof_path || ''),
    p_note: body.note ? String(body.note).slice(0, 500) : null
  });
  if (error) return fail(res, 400, error.message, 'transfer');
  return ok(res, { submitted: true });
}

async function release(req, res) {
  const auth = String(req.headers.authorization || '');
  const secret = process.env.CRON_SECRET;
  if (!secret || auth !== `Bearer ${secret}`) return fail(res, 401, 'Unauthorized', 'cron');

  const db = adminClient();
  const { data: setting } = await db.from('platform_settings').select('value').eq('key', 'pricing').maybeSingle();
  const days = Number(setting?.value?.payout_release_days ?? 7);

  await db.rpc('expire_pending_orders');
  await db.rpc('expire_subscriptions');
  await db.rpc('remind_expiring_subscriptions');
  await flushBizLedger(db, { budgetMs: 8000 }); // anything that could not be sent earlier
  const { data, error } = await db.rpc('release_payouts', { p_release_after_days: days });
  if (error) return fail(res, 500, 'Release failed');
  return ok(res, { payouts_created: data ?? 0, release_after_days: days });
}

export default wrap(async (req, res) => {
  switch (getAction(req)) {
    case 'initiate': return initiate(req, res);
    case 'initiate-manual': return initiateManual(req, res);
    case 'quote': return quote(req, res);
    case 'initiate-vendor-direct': return initiateVendorDirect(req, res);
    case 'submit-transfer': return submitTransfer(req, res);
    case 'submit-vendor-transfer': return submitVendorTransfer(req, res);
    case 'verify': return verify(req, res);
    case 'webhook': return webhook(req, res);
    case 'release': return release(req, res);
    default: return fail(res, 404, 'Unknown payments action', 'action');
  }
});
