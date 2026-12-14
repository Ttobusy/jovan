"use strict";

const {
  createAdminClient,
  paystack,
  paymentsEnabled,
  send,
} = require("../../lib/payments");

async function releaseOrder(admin, orderId) {
  const orderResult = await admin.from("jovan_payment_orders")
    .select("vendor_id").eq("id", orderId).maybeSingle();
  if (orderResult.error) throw new Error("Could not load the vendor for this payout.");
  if (!orderResult.data) return { status: "order_not_found" };
  const accountResult = await admin.from("jovan_vendor_payout_accounts")
    .select("recipient_code").eq("vendor_id", orderResult.data.vendor_id).maybeSingle();
  if (accountResult.error) throw new Error("Could not load the verified vendor payout destination.");
  if (!accountResult.data) return { status: "waiting_for_vendor_bank_account" };

  const claim = await admin.rpc("jovan_prepare_vendor_payout", { p_order_id: orderId });
  if (claim.error) throw new Error("Could not prepare vendor payout: " + claim.error.message);
  if (!claim.data) return { status: "not_eligible" };
  let transfer;
  try {
    transfer = await paystack("/transfer", {
      method: "POST",
      body: {
        source: "balance",
        amount: Number(claim.data.amount_kobo),
        recipient: accountResult.data.recipient_code,
        reference: claim.data.reference,
        reason: "JOVAN order " + String(orderId).slice(0, 8),
      },
    });
  } catch (error) {
    try {
      transfer = await paystack("/transfer/verify/" + encodeURIComponent(claim.data.reference));
    } catch (_) {
      throw error;
    }
  }
  const transferStatus = String(transfer.status || "").toLowerCase();
  if (!["success", "pending"].includes(transferStatus)) {
    const reason = transferStatus === "otp"
      ? "Paystack requires transfer OTP approval before automated payouts can proceed."
      : "Paystack did not accept the vendor transfer.";
    await recordTransferFailure(admin, orderId, reason);
    return { status: "failed", reason };
  }
  const saved = await admin.from("jovan_vendor_payouts")
    .update({
      transfer_code: transfer.transfer_code || null,
      status: transferStatus === "success" ? "paid" : "processing",
      failure_reason: null,
      updated_at: new Date().toISOString(),
    })
    .eq("order_id", orderId);
  if (saved.error) throw new Error("Paystack accepted the transfer but JOVAN could not save its status.");
  if (transferStatus === "success") {
    const orderSaved = await admin.from("jovan_payment_orders")
      .update({ payout_status: "paid", updated_at: new Date().toISOString() })
      .eq("id", orderId);
    if (orderSaved.error) throw new Error("Paystack paid the vendor but JOVAN could not update the order.");
  }
  return { status: transferStatus };
}

async function recordTransferFailure(admin, orderId, reason) {
  const safeReason = String(reason || "Transfer could not be completed.").slice(0, 300);
  const payout = await admin.from("jovan_vendor_payouts")
    .update({ status: "failed", failure_reason: safeReason, updated_at: new Date().toISOString() })
    .eq("order_id", orderId);
  if (payout.error) throw new Error("Could not record vendor transfer failure.");
  const order = await admin.from("jovan_payment_orders")
    .update({ payout_status: "failed", updated_at: new Date().toISOString() })
    .eq("id", orderId);
  if (order.error) throw new Error("Could not update order after transfer failure.");
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") return send(res, 405, { error: "Use GET or POST to run payout release." });
  const cronSecret = process.env.CRON_SECRET;
  const authorization = String(req.headers.authorization || "");
  if (!cronSecret || authorization !== "Bearer " + cronSecret) {
    return send(res, 401, { error: "Scheduled payout authorization is required." });
  }
  if (!paymentsEnabled()) return send(res, 503, { error: "Online payments are not enabled." });
  try {
    const admin = createAdminClient();
    const now = new Date();
    const result = await admin.from("jovan_payment_orders")
      .select("id,fulfillment_status,auto_release_at")
      .eq("payment_status", "paid")
      .in("payout_status", ["pending", "failed"])
      .neq("dispute_status", "open")
      .order("created_at", { ascending: true })
      .limit(200);
    if (result.error) throw new Error("Could not load due vendor payouts: " + result.error.message);
    const due = (result.data || []).filter((order) =>
      order.fulfillment_status === "delivered" ||
      (order.auto_release_at && Date.parse(order.auto_release_at) <= now.getTime())
    );
    const outcomes = [];
    for (const order of due) {
      try {
        outcomes.push({ order_id: order.id, ...(await releaseOrder(admin, order.id)) });
      } catch (error) {
        console.error("Could not release JOVAN vendor payout:", order.id, error.message);
        try { await recordTransferFailure(admin, order.id, error.message); } catch (saveError) {
          console.error("Could not record payout failure:", saveError.message);
        }
        outcomes.push({ order_id: order.id, status: "failed" });
      }
    }
    return send(res, 200, { processed: outcomes.length, outcomes });
  } catch (error) {
    console.error("Scheduled payout release failed:", error.message);
    return send(res, 503, { error: "Payout release could not run. It will be retried on the next schedule." });
  }
};

module.exports.releaseOrder = releaseOrder;
module.exports.recordTransferFailure = recordTransferFailure;
