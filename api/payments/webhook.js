"use strict";

const { createAdminClient, paystack, send } = require("../../lib/payments");
const { validPaystackSignature } = require("../../lib/payment-utils");
const { verifyReference } = require("../../lib/api/payments/verify");
const { sendVendorOrderNotification } = require("../../lib/api/payments/vendor-order-email");

async function readRawBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === "string") return Buffer.from(req.body, "utf8");
  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

async function claimEvent(admin, key, type) {
  const result = await admin.from("jovan_payment_webhook_events")
    .insert({ event_key: key, event_type: type, status: "processing" });
  if (!result.error) return true;
  if (result.error.code !== "23505") throw new Error("Could not claim Paystack webhook event.");
  const existing = await admin.from("jovan_payment_webhook_events")
    .select("status,processed_at").eq("event_key", key).maybeSingle();
  if (existing.error) throw new Error("Could not check Paystack webhook event status.");
  if (existing.data && existing.data.status === "processed") return false;
  const staleBefore = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  if (existing.data && existing.data.status === "processing" &&
      Date.parse(existing.data.processed_at) < Date.parse(staleBefore)) {
    const reclaimed = await admin.from("jovan_payment_webhook_events")
      .update({ processed_at: new Date().toISOString() })
      .eq("event_key", key).eq("status", "processing").lt("processed_at", staleBefore)
      .select("event_key").maybeSingle();
    if (reclaimed.error) throw new Error("Could not reclaim stalled Paystack webhook event.");
    return Boolean(reclaimed.data);
  }
  return null;
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST for Paystack webhooks." });
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) return send(res, 503, { error: "Paystack webhook is not configured." });
  let admin;
  let claimedEventKey = null;
  try {
    const rawBody = await readRawBody(req);
    const signature = String(req.headers["x-paystack-signature"] || "");
    if (!validPaystackSignature(rawBody, signature, secret)) {
      return send(res, 401, { error: "Webhook signature is invalid." });
    }
    let event;
    try { event = JSON.parse(rawBody.toString("utf8")); } catch (_) {
      return send(res, 400, { error: "Webhook body is not valid JSON." });
    }
    if (!event || typeof event.event !== "string" || !event.data || typeof event.data !== "object") {
      return send(res, 400, { error: "Webhook event is incomplete." });
    }
    admin = createAdminClient();
    const data = event.data;
    const eventKey = event.event + ":" + String(data.id || data.reference || "");
    if (!eventKey || eventKey.endsWith(":")) return send(res, 400, { error: "Webhook event ID is missing." });
    const claimed = await claimEvent(admin, eventKey, event.event);
    if (claimed === false) return send(res, 200, { received: true, duplicate: true });
    if (claimed === null) return send(res, 503, { error: "This webhook event is already being processed. Retry shortly." });
    claimedEventKey = eventKey;

    if (event.event === "charge.success" && typeof data.reference === "string" && data.reference.startsWith("jv_")) {
      const verified = await verifyReference(data.reference, admin);
      if (verified.payment_status === "paid") {
        try {
          await sendVendorOrderNotification(verified.id, admin);
        } catch (error) {
          console.error("Could not email vendor about verified order:", error.message);
        }
      }
    } else if (event.event === "charge.failed" && typeof data.reference === "string" && data.reference.startsWith("jv_")) {
      await admin.rpc("jovan_fail_payment_order", { p_reference: data.reference });
    } else if (event.event === "transfer.success" || event.event === "transfer.failed" || event.event === "transfer.reversed") {
      const status = event.event === "transfer.success" ? "paid"
        : event.event === "transfer.reversed" ? "reversed" : "failed";
      const payout = await admin.from("jovan_vendor_payouts")
        .update({
          status,
          transfer_code: data.transfer_code || null,
          failure_reason: status === "failed" || status === "reversed" ? String(data.reason || event.event).slice(0, 300) : null,
          updated_at: new Date().toISOString(),
        })
        .eq("reference", String(data.reference || ""))
        .select("order_id")
        .maybeSingle();
      if (payout.error) throw new Error("Could not update payout from Paystack transfer event.");
      if (payout.data) {
        const orderStatus = status === "paid" ? "paid" : "failed";
        const orderUpdate = await admin.from("jovan_payment_orders")
          .update({ payout_status: orderStatus, updated_at: new Date().toISOString() })
          .eq("id", payout.data.order_id);
        if (orderUpdate.error) throw new Error("Could not update order payout status.");
      }
    } else if (event.event === "refund.processed" || event.event === "refund.failed") {
      const transactionId = data.transaction && typeof data.transaction === "object"
        ? String(data.transaction.id || "")
        : String(data.transaction || "");
      if (transactionId) {
        const existing = await admin.from("jovan_payment_orders")
          .select("id,amount_kobo,refund_amount_kobo,dispute_status,commission_kobo,payment_status")
          .eq("paystack_transaction_id", transactionId);
        if (existing.error) throw new Error("Could not locate the refunded payment order.");
        if (!existing.data || existing.data.length !== 1) throw new Error("Refund did not match exactly one JOVAN order.");
        const order = existing.data[0];
        if (event.event === "refund.processed") {
          const refundAmount = Number(data.amount || 0);
          if (!Number.isSafeInteger(refundAmount) || refundAmount <= 0 ||
              Number(order.refund_amount_kobo || 0) + refundAmount > Number(order.amount_kobo)) {
            throw new Error("Paystack refund amount is invalid for this order.");
          }
          const totalRefunded = Number(order.refund_amount_kobo || 0) + refundAmount;
          const fullyRefunded = totalRefunded >= Number(order.amount_kobo);
          const orderChanges = {
            refund_amount_kobo: totalRefunded,
            payment_status: fullyRefunded ? "refunded" : "paid",
            fulfillment_status: fullyRefunded ? "refunded"
              : order.dispute_status === "open" ? "disputed" : "processing",
            payout_status: "blocked",
            refunded_at: fullyRefunded ? new Date().toISOString() : null,
            updated_at: new Date().toISOString(),
          };
          if (fullyRefunded && order.dispute_status === "open") orderChanges.dispute_status = "resolved";
          const update = await admin.from("jovan_payment_orders").update(orderChanges).eq("id", order.id);
          if (update.error) throw new Error("Could not update refund state.");
        } else {
          const disputeOpen = order.dispute_status === "open";
          const update = await admin.from("jovan_payment_orders").update({
            payment_status: "paid",
            fulfillment_status: disputeOpen ? "disputed" : "processing",
            payout_status: disputeOpen ? "blocked" : "pending",
            refunded_at: null,
            updated_at: new Date().toISOString(),
          }).eq("id", order.id);
          if (update.error) throw new Error("Could not update refund state.");
        }
        if (event.event === "refund.processed" && Number(order.refund_amount_kobo || 0) + Number(data.amount || 0) >= Number(order.amount_kobo)) {
          const disputes = await admin.from("jovan_payment_disputes")
            .update({ status: "resolved", resolution: "refund", updated_at: new Date().toISOString() })
            .eq("order_id", order.id)
            .eq("status", "open");
          if (disputes.error) throw new Error("Could not resolve the refunded order dispute.");
        }
      }
    }

    const completed = await admin.from("jovan_payment_webhook_events")
      .update({ status: "processed", processed_at: new Date().toISOString() })
      .eq("event_key", eventKey).eq("status", "processing");
    if (completed.error) throw new Error("Could not finalize Paystack webhook event.");
    claimedEventKey = null;
    return send(res, 200, { received: true });
  } catch (error) {
    if (claimedEventKey && admin) {
      const released = await admin.from("jovan_payment_webhook_events")
        .delete().eq("event_key", claimedEventKey).eq("status", "processing");
      if (released.error) console.error("Could not release failed webhook claim:", released.error.message);
    }
    console.error("Paystack webhook processing failed:", error.message);
    return send(res, 500, { error: "Webhook could not be processed. Paystack may retry this event." });
  }
};

module.exports.config = { api: { bodyParser: false } };
module.exports.claimEvent = claimEvent;
