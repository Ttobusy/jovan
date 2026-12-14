"use strict";

const crypto = require("node:crypto");
const { normalizeRequestedItems, safePaystackCheckoutUrl } = require("../../lib/payment-utils");
const {
  authenticatedUser,
  createAdminClient,
  fail,
  originAllowed,
  paystack,
  paymentsEnabled,
  readBody,
  send,
  siteUrl,
} = require("../../lib/payments");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST to start payment." });
  if (!originAllowed(req)) return send(res, 403, { error: "This site is not allowed to start checkout." });
  if (!paymentsEnabled()) return send(res, 503, { error: "Verified Paystack checkout is not enabled yet. JOVAN orders cannot be placed until online payments are available." });

  let order;
  let checkoutInitializationStarted = false;
  try {
    const { user } = await authenticatedUser(req, ["customer", "vendor"]);
    const input = readBody(req, 16000);
    const storeId = typeof input.store_id === "string" ? input.store_id.trim() : "";
    const address = typeof input.delivery_address === "string" ? input.delivery_address.trim() : "";
    const customerName = typeof input.customer_name === "string"
      ? input.customer_name.trim()
      : String(user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name) || "").trim();
    const phone = typeof input.customer_phone === "string" ? input.customer_phone.trim() : "";
    if (!storeId || storeId.length > 120 || address.length < 5 || address.length > 1000 ||
        customerName.length < 1 || customerName.length > 160 || phone.length > 40 ||
        !Array.isArray(input.items) || input.items.length < 1 || input.items.length > 30 ||
        !user.email || user.email.length > 320) {
      throw Object.assign(new Error("Enter your name, a delivery address, and valid products before payment."), { status: 400 });
    }
    const items = normalizeRequestedItems(input.items);

    const admin = createAdminClient();
    const orderId = crypto.randomUUID();
    const reference = "jv_" + crypto.randomBytes(18).toString("hex");
    const created = await admin.rpc("jovan_create_payment_order", {
      p_order_id: orderId,
      p_reference: reference,
      p_customer_id: user.id,
      p_customer_name: customerName,
      p_customer_email: user.email,
      p_customer_phone: phone,
      p_delivery_address: address,
      p_store_id: storeId,
      p_items: items,
    });
    if (created.error || !created.data) {
      console.error("Could not create verified JOVAN payment order:", created.error && created.error.message);
      throw Object.assign(new Error("Could not validate this order against the live store catalog. Refresh your cart and try again."), { status: 409 });
    }
    order = created.data;
    checkoutInitializationStarted = true;
    const initialized = await paystack("/transaction/initialize", {
      method: "POST",
      body: {
        email: user.email,
        amount: Number(order.amount_kobo),
        currency: "NGN",
        reference,
        callback_url: siteUrl() + "/payment-return.html",
        channels: ["card", "bank_transfer", "ussd"],
        metadata: JSON.stringify({
          order_id: orderId,
          store_id: storeId,
          customer_id: user.id,
        }),
      },
    });
    if (!safePaystackCheckoutUrl(initialized.authorization_url) || !initialized.access_code) {
      throw Object.assign(new Error("Paystack did not return a secure checkout session."), { status: 502 });
    }
    const saved = await admin.from("jovan_payment_orders")
      .update({ paystack_access_code: initialized.access_code, updated_at: new Date().toISOString() })
      .eq("id", orderId);
    if (saved.error) {
      console.error("Could not save Paystack checkout session:", saved.error.message);
      throw Object.assign(new Error("Checkout could not be prepared. Please retry."), { status: 503 });
    }
    return send(res, 200, {
      authorization_url: initialized.authorization_url,
      reference,
      amount_kobo: Number(order.amount_kobo),
      currency: "NGN",
    });
  } catch (error) {
    if (order && order.reference && !checkoutInitializationStarted) {
      try {
        const admin = createAdminClient();
        await admin.rpc("jovan_fail_payment_order", { p_reference: order.reference });
      } catch (releaseError) {
        console.error("Could not release a failed checkout reservation:", releaseError.message);
      }
    }
    return fail(res, error);
  }
};
