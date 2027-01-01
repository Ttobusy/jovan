// Admin router. Every action is role-checked and audited.
import { wrap, readJson, getAction, ok, fail, methodNotAllowed } from './_lib/http.js';
import { adminClient } from './_lib/supabase.js';
import { requireAdmin } from './_lib/auth.js';
import { audit } from './_lib/audit.js';
import { refundTransaction } from './_lib/paystack.js';
import { rateLimit } from './_lib/rate.js';
import { emailOrder } from './_lib/email.js';
import { flushBizLedger } from './_lib/bizledger.js';
import { canRecordRefund, refundMessage } from './_lib/refunds.js';

export const config = { api: { bodyParser: false } };
const SETTING_KEYS = ['public_site', 'pricing', 'commission_notice', 'legal_links', 'payment_details'];

async function act(req, res, fn) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const me = await requireAdmin(req, res);
  if (!me) return;
  if (!(await rateLimit(req, 'admin:act', 60, 60, me.user.id))) {
    return fail(res, 429, 'Too many admin actions. Slow down.', 'rate');
  }
  const body = await readJson(req);
  return fn({ me, body, db: adminClient() });
}

async function setVendorStatus(req, res, status) {
  return act(req, res, async ({ me, body, db }) => {
    const { data: vendor } = await db.from('vendors').select('id, status, name').eq('id', body.vendor_id).maybeSingle();
    if (!vendor) return fail(res, 404, 'Store not found');
    const patch = { status };
    if (status === 'published') patch.published_at = new Date().toISOString();
    const { error } = await db.from('vendors').update(patch).eq('id', vendor.id);
    if (error) return fail(res, 500, 'Could not update the store');
    await audit(req, me.user.id, `admin.vendor.${status}`, { entity: 'vendors', entityId: vendor.id, before: { status: vendor.status }, after: { status } });
    return ok(res, { vendor_id: vendor.id, status });
  });
}

export default wrap(async (req, res) => {
  const action = getAction(req);
  switch (action) {
    case 'publish-vendor': return setVendorStatus(req, res, 'published');
    case 'suspend-vendor': return setVendorStatus(req, res, 'suspended');

    case 'set-plan':
      return act(req, res, async ({ me, body, db }) => {
        const plan = ['free', 'pro', 'featured'].includes(body.plan) ? body.plan : null;
        if (!plan) return fail(res, 400, 'Invalid plan');
        const { data: vendor } = await db.from('vendors').select('id, plan, featured_until').eq('id', body.vendor_id).maybeSingle();
        if (!vendor) return fail(res, 404, 'Store not found');
        const now = new Date();
        const patch = { plan };
        if (plan !== 'free') {
          const days = Math.min(Math.max(Number(body.days) || 30, 1), 365);
          patch.featured_until = new Date(now.getTime() + days * 86400000).toISOString();
          await db.from('featured_placements').insert({
            vendor_id: vendor.id, starts_at: now.toISOString(), ends_at: patch.featured_until,
            amount_kobo: 0, active: true
          });
        } else {
          patch.featured_until = null;
        }
        // One running plan per store. Without a subscription the daily check would undo it.
        await db.from('subscriptions').update({ status: 'cancelled' }).eq('vendor_id', vendor.id).eq('status', 'active');
        if (plan !== 'free') {
          await db.from('subscriptions').insert({
            vendor_id: vendor.id, plan, status: 'active', amount_kobo: 0,
            current_period_start: now.toISOString(),
            current_period_end: patch.featured_until
          });
        }
        await db.from('vendors').update(patch).eq('id', vendor.id);
        await audit(req, me.user.id, 'admin.vendor.plan', { entity: 'vendors', entityId: vendor.id, before: { plan: vendor.plan }, after: patch });
        return ok(res, { vendor_id: vendor.id, plan });
      });

    case 'set-commission-override':
      return act(req, res, async ({ me, body, db }) => {
        const bps = body.bps === null ? null : Number(body.bps);
        if (bps !== null && (!Number.isInteger(bps) || bps < 0 || bps > 10000)) return fail(res, 400, 'Invalid rate');
        const { data: vendor } = await db.from('vendors').select('id, commission_override_bps').eq('id', body.vendor_id).maybeSingle();
        if (!vendor) return fail(res, 404, 'Store not found');
        await db.from('vendors').update({ commission_override_bps: bps }).eq('id', vendor.id);
        await audit(req, me.user.id, 'admin.vendor.commission_override', { entity: 'vendors', entityId: vendor.id, before: vendor, after: { bps } });
        return ok(res, { vendor_id: vendor.id, bps });
      });

    case 'update-category-rate':
      return act(req, res, async ({ me, body, db }) => {
        const bps = Number(body.bps);
        if (!Number.isInteger(bps) || bps < 0 || bps > 10000) return fail(res, 400, 'Rate must be 0-10000 basis points');
        const { data: cat } = await db.from('categories').select('id, commission_bps').eq('id', body.category_id).maybeSingle();
        if (!cat) return fail(res, 404, 'Category not found');
        await db.from('categories').update({ commission_bps: bps }).eq('id', cat.id);
        await audit(req, me.user.id, 'admin.category.rate', { entity: 'categories', entityId: cat.id, before: cat, after: { bps } });
        return ok(res, { category_id: cat.id, bps });
      });

    case 'moderate-review':
      return act(req, res, async ({ me, body, db }) => {
        const status = ['published', 'rejected'].includes(body.status) ? body.status : null;
        if (!status) return fail(res, 400, 'Invalid review status');
        const { data: review } = await db.from('reviews').select('id, status').eq('id', body.review_id).maybeSingle();
        if (!review) return fail(res, 404, 'Review not found');
        await db.from('reviews').update({ status }).eq('id', review.id);
        await audit(req, me.user.id, 'admin.review.moderate', { entity: 'reviews', entityId: review.id, before: review, after: { status } });
        return ok(res, { review_id: review.id, status });
      });

    case 'refund-order':
      return act(req, res, async ({ me, body, db }) => {
        const { data: order } = await db.from('orders')
          .select('id, order_number, total_kobo, payment_status, status, paystack_reference').eq('id', body.order_id).maybeSingle();
        if (!order) return fail(res, 404, 'Order not found');
        if (order.payment_status !== 'success') return fail(res, 409, 'Only paid orders can be refunded');
        const amount = body.amount_kobo ? Math.min(Number(body.amount_kobo), Number(order.total_kobo)) : undefined;
        const refund = await refundTransaction({ reference: order.paystack_reference, amountKobo: amount });
        await db.from('orders').update({ refunded_kobo: amount ?? order.total_kobo }).eq('id', order.id);
        await db.from('payments').update({ status: 'refunded' }).eq('reference', order.paystack_reference);
        await db.from('orders').update({ payment_status: 'refunded', status: 'refunded' }).eq('id', order.id);
        await audit(req, me.user.id, 'admin.order.refund', { entity: 'orders', entityId: order.id, before: order, after: { refund: refund?.id || refund?.reference || 'requested', amount } });
        await flushBizLedger(db);
        return ok(res, { order_id: order.id, refunded: true });
      });

    case 'mark-payout-paid':
      return act(req, res, async ({ me, body, db }) => {
        const { data: payout } = await db.from('payouts').select('id, status, amount_kobo').eq('id', body.payout_id).maybeSingle();
        if (!payout) return fail(res, 404, 'Payout not found');
        await db.from('payouts').update({ status: 'paid', processed_at: new Date().toISOString() }).eq('id', payout.id);
        await audit(req, me.user.id, 'admin.payout.paid', { entity: 'payouts', entityId: payout.id, before: payout, after: { status: 'paid' } });
        return ok(res, { payout_id: payout.id });
      });

    case 'confirm-transfer':
      return act(req, res, async ({ me, body, db }) => {
        const { error } = await db.rpc('confirm_manual_payment', {
          p_order_id: body.order_id, p_actor: me.user.id,
          p_note: body.note ? String(body.note).slice(0, 300) : null
        });
        if (error) return fail(res, 400, error.message, 'confirm');
        await audit(req, me.user.id, 'admin.transfer.confirmed', { entity: 'orders', entityId: body.order_id });
        await emailOrder(db, body.order_id, 'Payment confirmed', 'Thank you - your transfer payment was confirmed.');
        await flushBizLedger(db);
        return ok(res, { confirmed: true });
      });

    case 'reject-transfer':
      return act(req, res, async ({ me, body, db }) => {
        const reason = String(body.reason || '').trim().slice(0, 300);
        if (!reason) return fail(res, 400, 'Give a reason for the customer', 'reason');
        const { error } = await db.rpc('reject_manual_payment', {
          p_order_id: body.order_id, p_actor: me.user.id, p_reason: reason
        });
        if (error) return fail(res, 400, error.message, 'reject');
        // Give the buyer a fresh day to send the right proof; the old deadline has usually passed.
        await db.from('orders').update({ payment_due_at: new Date(Date.now() + 86400000).toISOString() })
          .eq('id', body.order_id).eq('payment_method', 'vendor_direct').eq('payment_status', 'pending');
        await audit(req, me.user.id, 'admin.transfer.rejected', { entity: 'orders', entityId: body.order_id, after: { reason } });
        await emailOrder(db, body.order_id, 'Transfer could not be confirmed', `We could not confirm your transfer: ${reason}. You can send new proof from your order page for the next 24 hours, or contact support with your receipt.`);
        return ok(res, { rejected: true });
      });

    case 'refund-transfer':
      return act(req, res, async ({ me, body, db }) => {
        const { data: order } = await db.from('orders')
          .select('id, order_number, total_kobo, payment_status, payment_method').eq('id', body.order_id).maybeSingle();
        if (!order) return fail(res, 404, 'Order not found');
        if (!canRecordRefund(order)) {
          return fail(res, 409, 'Only a paid bank-transfer order can be refunded here');
        }
        const amount = body.amount_kobo ? Math.min(Number(body.amount_kobo), Number(order.total_kobo)) : null;
        await db.from('orders').update({ refunded_kobo: amount ?? order.total_kobo }).eq('id', order.id);
        const { data: recorded, error } = await db.rpc('refund_manual_payment', {
          p_order_id: order.id, p_actor: me.user.id, p_amount_kobo: amount,
          p_note: body.note ? String(body.note).slice(0, 300) : null
        });
        if (error) return fail(res, 400, error.message, 'refund');
        await audit(req, me.user.id, 'admin.transfer.refunded', { entity: 'orders', entityId: order.id, before: order, after: { amount: recorded } });
        await emailOrder(db, order.id, 'Refund recorded', refundMessage(order.payment_method, recorded));
        await flushBizLedger(db);
        return ok(res, { refunded: true, amount_kobo: recorded });
      });

    case 'list-auth-users':
      return act(req, res, async ({ db }) => {
        const { data, error } = await db.auth.admin.listUsers({ page: 1, perPage: 100 });
        if (error) return fail(res, 400, error.message, 'auth');
        return ok(res, {
          users: (data?.users || []).map((u) => ({
            id: u.id, email: u.email, email_confirmed_at: u.email_confirmed_at || null,
            created_at: u.created_at, last_sign_in_at: u.last_sign_in_at || null
          }))
        });
      });

    case 'confirm-user-email':
      return act(req, res, async ({ me, body, db }) => {
        if (!/^[0-9a-f-]{36}$/i.test(String(body.user_id || ''))) return fail(res, 400, 'Invalid user');
        const { data, error } = await db.auth.admin.updateUserById(body.user_id, { email_confirm: true });
        if (error) return fail(res, 400, error.message, 'auth');
        await audit(req, me.user.id, 'admin.user.email_confirmed', { entity: 'auth.users', entityId: body.user_id, after: { email: data?.user?.email } });
        return ok(res, { confirmed: true });
      });

    case 'save-review':
      return act(req, res, async ({ me, body, db }) => {
        const note = String(body.note || '').trim().slice(0, 1000);
        if (!note) return fail(res, 400, 'Write a note first', 'note');
        const entity = String(body.entity || '').slice(0, 40);
        const entityId = String(body.entity_id || '').slice(0, 100);
        await db.from('audit_logs').insert({
          actor_id: me.user.id, action: 'admin.review', entity, entity_id: entityId, after: { note }
        });
        return ok(res, { saved: true });
      });

    case 'grant-bundle':
      return act(req, res, async ({ me, body, db }) => {
        if (!/^[0-9a-f-]{36}$/i.test(String(body.account_id || ''))) return fail(res, 400, 'Invalid account');
        const plan = ['pro', 'featured'].includes(body.plan) ? body.plan : null;
        if (!plan) return fail(res, 400, 'Choose a bundle');
        const { data: profile } = await db.from('profiles').select('id, full_name').eq('id', body.account_id).maybeSingle();
        if (!profile) return fail(res, 404, 'Account not found');
        const { data: active } = await db.from('subscriptions').select('id').eq('account_id', profile.id).eq('status', 'active').limit(1);
        if (active?.length) return fail(res, 409, 'This account already has an active bundle');

        const { data: setting } = await db.from('platform_settings').select('value').eq('key', 'pricing').maybeSingle();
        const planData = setting?.value?.plans?.[plan] || {};
        const benefits = Array.isArray(planData.includes) ? planData.includes : [];
        const now = new Date().toISOString();
        const { data: sub, error } = await db.from('subscriptions').insert({
          account_id: profile.id, plan, status: 'pending', amount_kobo: 0,
          benefits, current_period_start: now, current_period_end: now
        }).select('id').single();
        if (error) return fail(res, 400, error.message, 'bundle');
        const { error: actErr } = await db.rpc('activate_subscription', { p_id: sub.id, p_actor: me.user.id });
        if (actErr) return fail(res, 400, actErr.message, 'bundle');
        await audit(req, me.user.id, 'admin.bundle.granted', { entity: 'subscriptions', entityId: sub.id, after: { account: profile.id, plan, reason: body.reason || null } });
        return ok(res, { granted: true, subscription_id: sub.id });
      });

    case 'activate-bundle':
      return act(req, res, async ({ me, body, db }) => {
        if (!/^[0-9a-f-]{36}$/i.test(String(body.subscription_id || ''))) return fail(res, 400, 'Invalid bundle');
        const { error } = await db.rpc('activate_subscription', { p_id: body.subscription_id, p_actor: me.user.id });
        if (error) return fail(res, 400, error.message, 'bundle');
        await audit(req, me.user.id, 'admin.bundle.activated', { entity: 'subscriptions', entityId: body.subscription_id });
        return ok(res, { activated: true });
      });

    case 'revoke-bundle':
      return act(req, res, async ({ me, body, db }) => {
        if (!/^[0-9a-f-]{36}$/i.test(String(body.subscription_id || ''))) return fail(res, 400, 'Invalid bundle');
        const { data: sub } = await db.from('subscriptions').select('id, status, account_id, plan').eq('id', body.subscription_id).maybeSingle();
        if (!sub) return fail(res, 404, 'Bundle not found');
        await db.from('subscriptions').update({ status: 'cancelled' }).eq('id', sub.id);
        if (sub.account_id) {
          const { count } = await db.from('subscriptions').select('id', { count: 'exact', head: true })
            .eq('account_id', sub.account_id).eq('status', 'active');
          if (!count) await db.from('vendors').update({ plan: 'free', featured_until: null }).eq('owner_id', sub.account_id);
          await db.from('notifications').insert({
            user_id: sub.account_id, kind: 'bundle',
            title: `Your ${sub.plan} bundle was cancelled`,
            body: 'Contact JOVAN support if you think this is a mistake.'
          });
        }
        await audit(req, me.user.id, 'admin.bundle.revoked', { entity: 'subscriptions', entityId: sub.id, before: sub, after: { status: 'cancelled' } });
        return ok(res, { revoked: true });
      });

    case 'delete-bundle':
      return act(req, res, async ({ me, body, db }) => {
        if (!/^[0-9a-f-]{36}$/i.test(String(body.subscription_id || ''))) return fail(res, 400, 'Invalid bundle');
        const { data: sub } = await db.from('subscriptions').select('id, status, plan').eq('id', body.subscription_id).maybeSingle();
        if (!sub) return fail(res, 404, 'Bundle not found');
        if (sub.status === 'active') return fail(res, 409, 'Revoke the active bundle first');
        await db.from('subscriptions').delete().eq('id', sub.id);
        await audit(req, me.user.id, 'admin.bundle.deleted', { entity: 'subscriptions', entityId: sub.id, before: sub });
        return ok(res, { deleted: true });
      });

    case 'reject-bundle':
      return act(req, res, async ({ me, body, db }) => {
        if (!/^[0-9a-f-]{36}$/i.test(String(body.subscription_id || ''))) return fail(res, 400, 'Invalid bundle');
        const { data: sub } = await db.from('subscriptions').select('id, status, account_id').eq('id', body.subscription_id).maybeSingle();
        if (!sub) return fail(res, 404, 'Bundle not found');
        await db.from('subscriptions').update({ status: 'cancelled' }).eq('id', sub.id);
        if (sub.account_id) {
          await db.from('notifications').insert({ user_id: sub.account_id, kind: 'bundle', title: 'Your bundle request was cancelled', body: 'Contact support if you already paid.' });
        }
        await audit(req, me.user.id, 'admin.bundle.rejected', { entity: 'subscriptions', entityId: sub.id });
        return ok(res, { rejected: true });
      });

    case 'mark-commission-paid':
      return act(req, res, async ({ me, body, db }) => {
        if (!/^[0-9a-f-]{36}$/i.test(String(body.charge_id || ''))) return fail(res, 400, 'Invalid charge');
        const { data: charge } = await db.from('commission_charges').select('id, amount_kobo, status, vendor_id').eq('id', body.charge_id).maybeSingle();
        if (!charge) return fail(res, 404, 'Charge not found');
        await db.from('commission_charges').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', charge.id);
        await audit(req, me.user.id, 'admin.commission.paid', { entity: 'commission_charges', entityId: charge.id, before: charge, after: { status: 'paid' } });
        return ok(res, { charge_id: charge.id });
      });

    case 'release-payouts':
      return act(req, res, async ({ me, db }) => {
        const { data: setting } = await db.from('platform_settings').select('value').eq('key', 'pricing').maybeSingle();
        const days = Number(setting?.value?.payout_release_days ?? 7);
        const { data, error } = await db.rpc('release_payouts', { p_release_after_days: days });
        if (error) return fail(res, 500, 'Release failed');
        await audit(req, me.user.id, 'admin.payout.release', { after: { created: data } });
        return ok(res, { created: data ?? 0 });
      });

    case 'update-settings':
      return act(req, res, async ({ me, body, db }) => {
        if (!SETTING_KEYS.includes(body.key)) return fail(res, 400, 'Unknown setting');
        if (!body.value || typeof body.value !== 'object') return fail(res, 400, 'Setting value must be an object');
        const { data: before } = await db.from('platform_settings').select('value').eq('key', body.key).maybeSingle();
        await db.from('platform_settings').upsert({ key: body.key, value: body.value, updated_by: me.user.id, updated_at: new Date().toISOString() });
        await audit(req, me.user.id, 'admin.settings.update', { entity: 'platform_settings', entityId: body.key, before: before?.value, after: body.value });
        return ok(res, { key: body.key });
      });

    default:
      return fail(res, 404, 'Unknown admin action', 'action');
  }
});
