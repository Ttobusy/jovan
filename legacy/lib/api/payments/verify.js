"use strict";

const {
  authenticatedUser,
  createAdminClient,
  fail,
  originAllowed,
  paystack,
  paymentsEnabled,
  send,
} = require("../../payments");
const { sendVendorOrderNotification } = require("./vendor-order-email");

async function verifyReference(reference, admin) {
  const found = await admin.from("jovan_payment_orders")
    .select("id,reference,customer_id,vendor_id,store_id,amount_kobo,payment_status")
    .eq("reference", reference)
    .maybeSingle();
  if (found.error) throw Object.assign(new Error("Could not load the payment order."), { status: 503 });
  if (!found.data) throw Object.assign(new Error("Payment order was not found."), { status: 404 });
  if (found.data.payment_status === "paid") return found.data;
  const result = await paystack("/transaction/verify/" + encodeURIComponent(reference));
  if (result.reference !== reference || result.currency !== "NGN") {
    throw Object.assign(new Error("Paystack verification details did not match this order."), { status: 409 });
  }
  if (result.status === "success") {
    const marked = await admin.rpc("jovan_mark_payment_order_paid", {
      p_reference: reference,
      p_transaction_id: String(result.id),
      p_amount_kobo: Number(result.amount),
      p_provider_fee_kobo: Number(result.fees || 0),
    });
    if (marked.error || marked.data !== true) {
      console.error("Could not record verified Paystack payment:", marked.error && marked.error.message);
      throw Object.assign(new Error("Payment was verified but JOVAN could not update the order. Contact support with reference " + reference + "."), { status: 503 });
    }
    found.data.payment_status = "paid";
  } else if (result.status === "failed" || result.status === "abandoned") {
    await admin.rpc("jovan_fail_payment_order", { p_reference: reference });
    found.data.payment_status = "failed";
  }
  return found.data;
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") return send(res, 405, { error: "Use GET to verify a payment." });
  if (!originAllowed(req)) return send(res, 403, { error: "This site is not allowed to verify payments." });
  if (!paymentsEnabled()) return send(res, 503, { error: "Online payments are not enabled." });
  try {
    const { user } = await authenticatedUser(req, ["customer", "vendor"]);
    const reference = String(req.query && req.query.reference || "").trim();
    if (!/^jv_[a-f0-9]{36}$/.test(reference)) {
      throw Object.assign(new Error("Payment reference is invalid."), { status: 400 });
    }
    const admin = createAdminClient();
    const verified = await verifyReference(reference, admin);
    if (verified.customer_id !== user.id) {
      throw Object.assign(new Error("This payment does not belong to your account."), { status: 403 });
    }
    let notification = { status: "pending", store_name: null, store_url: null };
    if (verified.payment_status === "paid") {
      try {
        notification = await sendVendorOrderNotification(verified.id, admin);
      } catch (error) {
        console.error("Could not send verified order details to vendor:", error.message);
        notification = {
          status: "failed",
          store_name: error.store_name || null,
          store_url: error.store_url || null,
        };
      }
    }
    return send(res, 200, {
      reference,
      payment_status: verified.payment_status,
      order_id: verified.id,
      store_id: verified.store_id,
      amount_kobo: Number(verified.amount_kobo),
      store_name: notification.store_name,
      store_url: notification.store_url,
      vendor_notification_status: notification.status,
    });
  } catch (error) {
    return fail(res, error);
  }
};

module.exports.verifyReference = verifyReference;
