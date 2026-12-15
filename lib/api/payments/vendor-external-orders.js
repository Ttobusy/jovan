"use strict";

const crypto = require("node:crypto");
const { normalizeRequestedItems, safePaystackCheckoutUrl } = require("../../payment-utils");
const {
  authenticatedUser,
  createAdminClient,
  fail,
  originAllowed,
  readBody,
  send,
} = require("../../payments");
const { sendVendorOrderNotification } = require("./vendor-order-email");

const ORDER_FIELDS = "id,reference,store_id,vendor_id,customer_id,customer_name,customer_email,customer_phone,delivery_address,items,amount_kobo,currency,payment_status,payment_method,vendor_payment_status,vendor_payment_details_snapshot,customer_payment_reference,vendor_payment_confirmed_at,vendor_payment_rejection_reason,created_at";

function externalOrderView(order) {
  return {
    id: order.id,
    reference: order.reference,
    store_id: order.store_id,
    store_name: order.store_name || "",
    customer_name: order.customer_name,
    customer_email: order.customer_email,
    customer_phone: order.customer_phone,
    delivery_address: order.delivery_address,
    items: order.items,
    amount_kobo: order.amount_kobo,
    currency: order.currency,
    payment_method: order.payment_method,
    payment_status: order.payment_status,
    vendor_payment_status: order.vendor_payment_status,
    payment_details: order.vendor_payment_details_snapshot,
    customer_payment_reference: order.customer_payment_reference,
    vendor_payment_confirmed_at: order.vendor_payment_confirmed_at,
    vendor_payment_rejection_reason: order.vendor_payment_rejection_reason,
    created_at: order.created_at,
  };
}

function validId(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function loadOwnedOrder(admin, orderId, userId) {
  if (!validId(orderId)) throw Object.assign(new Error("Choose a valid order."), { status: 400 });
  const result = await admin.from("jovan_payment_orders").select(ORDER_FIELDS)
    .eq("id", orderId).neq("payment_method", "jovan_paystack").maybeSingle();
  if (result.error) throw Object.assign(new Error("Could not load this payment order."), { status: 503 });
  if (!result.data || (result.data.customer_id !== userId && result.data.vendor_id !== userId)) {
    throw Object.assign(new Error("This payment order is unavailable to your account."), { status: 404 });
  }
  const store = await admin.from("jovan_public_stores")
    .select("store_name,store_data").eq("store_id", result.data.store_id).maybeSingle();
  if (!store.error && store.data) {
    const data = store.data.store_data && typeof store.data.store_data === "object" ? store.data.store_data : {};
    result.data.store_name = String(store.data.store_name || data.name || data.storeName || "").trim().slice(0, 120);
  }
  return result.data;
}

module.exports = async function handler(req, res) {
  if (!originAllowed(req)) return send(res, 403, { error: "This site is not allowed to access payment orders." });
  try {
    const { user, role } = await authenticatedUser(req, ["customer", "vendor"]);
    const admin = createAdminClient();

    if (req.method === "GET") {
      if (req.query && req.query.order_id) {
        const order = await loadOwnedOrder(admin, String(req.query.order_id), user.id);
        return send(res, 200, { order: externalOrderView(order) });
      }
      let query = admin.from("jovan_payment_orders").select(ORDER_FIELDS)
        .neq("payment_method", "jovan_paystack")
        .order("created_at", { ascending: false }).limit(100);
      query = role === "vendor" ? query.eq("vendor_id", user.id) : query.eq("customer_id", user.id);
      const result = await query;
      if (result.error) throw Object.assign(new Error("Could not load your external-payment orders."), { status: 503 });
      return send(res, 200, { orders: (result.data || []).map(externalOrderView) });
    }

    if (req.method !== "POST") return send(res, 405, { error: "Use GET or POST to access payment orders." });
    const input = readBody(req, 18000);
    if (input.action === "create") {
      if (role !== "customer" && role !== "vendor") {
        throw Object.assign(new Error("Sign in with a customer account to place an order."), { status: 403 });
      }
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
        throw Object.assign(new Error("Enter your name, delivery address, and valid products before placing an order."), { status: 400 });
      }
      const items = normalizeRequestedItems(input.items);
      const storeResult = await admin.from("jovan_public_stores")
        .select("store_id,owner_id,store_name,store_data")
        .eq("store_id", storeId).is("deleted_at", null).maybeSingle();
      if (storeResult.error || !storeResult.data || !storeResult.data.owner_id) {
        throw Object.assign(new Error("This store is unavailable. Refresh and try again."), { status: 404 });
      }
      const methodResult = await admin.from("jovan_vendor_checkout_methods")
        .select("method,paystack_url,bank_name,account_name,account_number")
        .eq("vendor_id", storeResult.data.owner_id).maybeSingle();
      if (methodResult.error || !methodResult.data) {
        throw Object.assign(new Error("This vendor has not set up customer payments yet."), { status: 409 });
      }
      const paymentDetails = methodResult.data;
      if ((paymentDetails.method === "vendor_paystack_link" && !safePaystackCheckoutUrl(paymentDetails.paystack_url)) ||
          (paymentDetails.method === "bank_transfer" &&
            (!paymentDetails.bank_name || !paymentDetails.account_name || !/^\d{10}$/.test(paymentDetails.account_number)))) {
        throw Object.assign(new Error("This vendor's payment details need updating. Contact the store before placing your order."), { status: 409 });
      }

      const orderId = crypto.randomUUID();
      const reference = "jve_" + crypto.randomBytes(16).toString("hex");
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
        console.error("Could not create vendor-managed payment order:", created.error && created.error.message);
        throw Object.assign(new Error("Could not validate this order against the live store catalog. Refresh your cart and try again."), { status: 409 });
      }
      if (created.data.vendor_id !== storeResult.data.owner_id || created.data.store_id !== storeId) {
        await admin.rpc("jovan_fail_payment_order", { p_reference: reference });
        throw Object.assign(new Error("The store owner changed while this order was being prepared. Refresh the store and try again."), { status: 409 });
      }
      const saved = await admin.from("jovan_payment_orders")
        .update({
          payment_method: paymentDetails.method,
          vendor_payment_status: "awaiting_payment",
          vendor_payment_details_snapshot: paymentDetails,
          updated_at: new Date().toISOString(),
        })
        .eq("id", orderId);
      if (saved.error) {
        console.error("Could not attach the vendor's payment details to the order:", saved.error.message);
        await admin.rpc("jovan_fail_payment_order", { p_reference: reference });
        throw Object.assign(new Error("The order could not be prepared. Please retry."), { status: 503 });
      }
      const reservation = await admin.from("jovan_payment_stock_reservations")
        .update({ expires_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString() })
        .eq("order_id", orderId).eq("status", "reserved");
      if (reservation.error) {
        console.error("Could not extend the vendor payment stock reservation:", reservation.error.message);
        await admin.rpc("jovan_fail_payment_order", { p_reference: reference });
        throw Object.assign(new Error("The order could not reserve its products. Please refresh your cart and retry."), { status: 503 });
      }
      const orderResult = await admin.from("jovan_payment_orders").select(ORDER_FIELDS).eq("id", orderId).single();
      if (orderResult.error || !orderResult.data) {
        throw Object.assign(new Error("The order was created but could not be loaded. Open your customer dashboard to check its status."), { status: 503 });
      }
      return send(res, 201, { order: externalOrderView(orderResult.data) });
    }

    if (!validId(input.order_id)) throw Object.assign(new Error("Choose a valid payment order."), { status: 400 });
    if (input.action === "report_payment") {
      if (role !== "customer") throw Object.assign(new Error("Only the customer who placed this order can report payment."), { status: 403 });
      const paymentReference = typeof input.payment_reference === "string" ? input.payment_reference.trim() : "";
      if (paymentReference.length < 3 || paymentReference.length > 120) {
        throw Object.assign(new Error("Enter a payment reference between 3 and 120 characters."), { status: 400 });
      }
      const result = await admin.rpc("jovan_report_vendor_external_payment", {
        p_order_id: input.order_id,
        p_customer_id: user.id,
        p_customer_reference: paymentReference,
      });
      if (result.error) throw Object.assign(new Error("Could not report this payment. Try again."), { status: 503 });
      if (!result.data) throw Object.assign(new Error("This order is not waiting for a payment report."), { status: 409 });
      return send(res, 200, { status: "payment_reported" });
    }

    if (input.action === "confirm_payment") {
      if (role !== "vendor") throw Object.assign(new Error("Only the vendor can confirm a reported payment."), { status: 403 });
      const confirmed = await admin.rpc("jovan_confirm_vendor_external_payment", {
        p_order_id: input.order_id,
        p_vendor_id: user.id,
      });
      if (confirmed.error) throw Object.assign(new Error("Could not confirm this payment. Try again."), { status: 503 });
      if (!confirmed.data) throw Object.assign(new Error("This order is not ready to confirm, or its stock is no longer available. Contact the customer to resolve the payment."), { status: 409 });
      try {
        const notification = await sendVendorOrderNotification(input.order_id, admin);
        return send(res, 200, { status: "vendor_confirmed", notification_status: notification.status });
      } catch (error) {
        console.error("Vendor payment was confirmed but the order email failed:", error.message);
        return send(res, 200, {
          status: "vendor_confirmed",
          notification_status: "failed",
          notification_error: error.message,
        });
      }
    }

    if (input.action === "retry_vendor_email") {
      if (role !== "vendor") throw Object.assign(new Error("Only the store vendor can retry this order email."), { status: 403 });
      const order = await loadOwnedOrder(admin, input.order_id, user.id);
      if (order.vendor_id !== user.id || order.vendor_payment_status !== "vendor_confirmed") {
        throw Object.assign(new Error("Only a vendor-confirmed order can send this notification."), { status: 409 });
      }
      const notification = await sendVendorOrderNotification(input.order_id, admin);
      return send(res, 200, { status: "vendor_confirmed", notification_status: notification.status });
    }

    if (input.action === "reject_payment") {
      if (role !== "vendor") throw Object.assign(new Error("Only the vendor can review a reported payment."), { status: 403 });
      const reason = typeof input.reason === "string" ? input.reason.trim() : "";
      if (reason.length < 5 || reason.length > 500) {
        throw Object.assign(new Error("Explain the payment issue in 5 to 500 characters."), { status: 400 });
      }
      const rejected = await admin.rpc("jovan_reject_vendor_external_payment", {
        p_order_id: input.order_id,
        p_vendor_id: user.id,
        p_reason: reason,
      });
      if (rejected.error) throw Object.assign(new Error("Could not update this payment report. Try again."), { status: 503 });
      if (!rejected.data) throw Object.assign(new Error("This order is not waiting for vendor review."), { status: 409 });
      return send(res, 200, { status: "vendor_rejected" });
    }

    throw Object.assign(new Error("Choose a valid payment-order action."), { status: 400 });
  } catch (error) {
    return fail(res, error);
  }
};

module.exports._test = { externalOrderView, validId };
