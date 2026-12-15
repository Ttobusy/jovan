"use strict";

const {
  authenticatedUser,
  createAdminClient,
  fail,
  originAllowed,
  paystack,
  paymentsEnabled,
  readBody,
  send,
} = require("../../payments");
const { releaseOrder, recordTransferFailure } = require("./release-due");

function publicOrder(row, role) {
  const result = {
    id: row.id,
    reference: row.reference,
    store_id: row.store_id,
    items: (Array.isArray(row.items) ? row.items : []).map((item) => {
      if (role === "vendor" || role === "admin") return item;
      const customerItem = Object.assign({}, item);
      delete customerItem.cost_at_purchase_kobo;
      return customerItem;
    }),
    amount_kobo: row.amount_kobo,
    currency: row.currency,
    payment_status: row.payment_status,
    fulfillment_status: row.fulfillment_status,
    payout_status: row.payout_status,
    dispute_status: row.dispute_status,
    created_at: row.created_at,
    shipped_at: row.shipped_at,
    auto_release_at: row.auto_release_at,
    released_at: row.released_at,
    dispute_reason: row.dispute_reason,
    vendor_response: row.vendor_response,
  };
  if (role === "customer") {
    result.reviewed_product_ids = Array.isArray(row.reviewed_product_ids) ? row.reviewed_product_ids : [];
  }
  if (role === "vendor" || role === "admin") {
    result.customer_name = row.customer_name;
    result.customer_phone = row.customer_phone;
    result.delivery_address = row.delivery_address;
    result.commission_kobo = row.commission_kobo;
    result.provider_fee_kobo = row.provider_fee_kobo;
    result.commission_rate_bps = row.commission_rate_bps;
  }
  return result;
}

async function loadOrder(admin, id) {
  const result = await admin.from("jovan_payment_orders").select("*").eq("id", id).maybeSingle();
  if (result.error) throw Object.assign(new Error("Could not load this payment order."), { status: 503 });
  if (!result.data) throw Object.assign(new Error("Payment order was not found."), { status: 404 });
  return result.data;
}

async function openDispute(admin, order, user, kind, reason) {
  const result = await admin.rpc("jovan_update_payment_fulfillment", {
    p_order_id: order.id,
    p_actor_id: user.id,
    p_action: kind,
    p_reason: reason,
  });
  if (result.error) {
    console.error("Could not open order dispute:", result.error.message);
    throw Object.assign(new Error("Could not open the dispute. Please retry."), { status: 503 });
  }
  if (!result.data) {
    throw Object.assign(new Error("This order is not eligible for a new dispute or refund request."), { status: 409 });
  }
}

module.exports = async function handler(req, res) {
  if (!originAllowed(req)) return send(res, 403, { error: "This site is not allowed to access orders." });
  if (!paymentsEnabled()) return send(res, 503, { error: "Online payment orders are not enabled." });
  try {
    if (req.method === "GET") {
      const { user, role } = await authenticatedUser(req, ["customer", "vendor", "admin"]);
      const admin = createAdminClient();
      if (role === "admin") {
        const result = await admin.from("jovan_payment_orders").select(
          "id,reference,customer_id,vendor_id,store_id,customer_name,customer_email,customer_phone,delivery_address,items,amount_kobo,commission_kobo,commission_rate_bps,provider_fee_kobo,currency,payment_status,fulfillment_status,payout_status,dispute_status,dispute_reason,vendor_response,created_at,shipped_at,auto_release_at,released_at"
        ).or("dispute_status.eq.open,payment_status.eq.refund_pending")
                  .eq("payment_method", "jovan_paystack")
          .order("created_at", { ascending: false }).limit(200);
        if (result.error) {
          console.error("Could not load JOVAN payment cases:", result.error.message);
          throw Object.assign(new Error("Could not load payment cases."), { status: 503 });
        }
        return send(res, 200, { orders: (result.data || []).map((row) => Object.assign(
          publicOrder(row, "admin"),
          { customer_email: row.customer_email, vendor_id: row.vendor_id, customer_id: row.customer_id }
        )) });
      }
      const customerView = req.query && req.query.view === "customer";
      if (customerView && role !== "vendor") {
        throw Object.assign(new Error("Customer order access is not available for this account."), { status: 403 });
      }
      const resultRole = customerView ? "customer" : role;
      const field = resultRole === "vendor" ? "vendor_id" : "customer_id";
      const result = await admin.from("jovan_payment_orders").select(
        "id,reference,customer_id,vendor_id,store_id,customer_name,customer_phone,delivery_address,items,amount_kobo,commission_kobo,commission_rate_bps,provider_fee_kobo,currency,payment_status,fulfillment_status,payout_status,dispute_status,dispute_reason,vendor_response,created_at,shipped_at,auto_release_at,released_at"
      ).eq(field, user.id).eq("payment_method", "jovan_paystack")
        .order("created_at", { ascending: false }).limit(100);
      if (result.error) {
        console.error("Could not load payment orders:", result.error.message);
        throw Object.assign(new Error("Could not load online orders. Try again shortly."), { status: 503 });
      }
      const rows = result.data || [];
      if (resultRole === "customer" && rows.length) {
        const reviews = await admin.from("jovan_store_reviews")
          .select("order_id,product_id")
          .in("order_id", rows.map((row) => row.id))
          .not("product_id", "is", null);
        if (reviews.error) {
          console.error("Could not load reviewed products for customer orders:", reviews.error.message);
          throw Object.assign(new Error("Could not load product review status for your orders."), { status: 503 });
        }
        const reviewedByOrder = new Map();
        (reviews.data || []).forEach((review) => {
          if (!reviewedByOrder.has(review.order_id)) reviewedByOrder.set(review.order_id, []);
          reviewedByOrder.get(review.order_id).push(review.product_id);
        });
        rows.forEach((row) => { row.reviewed_product_ids = reviewedByOrder.get(row.id) || []; });
      }
      return send(res, 200, { orders: rows.map((row) => publicOrder(row, resultRole)) });
    }

    if (req.method !== "POST") return send(res, 405, { error: "Use GET or POST to access payment orders." });
    const { user, role } = await authenticatedUser(req, ["customer", "vendor", "admin"]);
    const input = readBody(req, 8000);
    const orderId = typeof input.order_id === "string" ? input.order_id : "";
    const action = typeof input.action === "string" ? input.action : "";
    const admin = createAdminClient();
    const order = await loadOrder(admin, orderId);
    if (order.payment_method !== "jovan_paystack") {
      throw Object.assign(new Error("Vendor-managed payments must be reviewed from the vendor payment orders inbox."), { status: 409 });
    }

    if (action === "ship") {
      if (role !== "vendor" || order.vendor_id !== user.id) {
        throw Object.assign(new Error("Only this order's vendor can update fulfillment."), { status: 403 });
      }
      const result = await admin.rpc("jovan_update_payment_fulfillment", {
        p_order_id: order.id, p_actor_id: user.id, p_action: "ship", p_reason: null,
      });
      if (result.error) throw Object.assign(new Error("Could not update order delivery status."), { status: 503 });
      if (!result.data) throw Object.assign(new Error("This order cannot be marked as shipped."), { status: 409 });
      return send(res, 200, { success: true, fulfillment_status: "shipped", auto_release_days: 7 });
    }

    if (action === "confirm_delivery") {
      if (!["customer", "vendor"].includes(role) || order.customer_id !== user.id) {
        throw Object.assign(new Error("Only the customer who paid can confirm delivery."), { status: 403 });
      }
      const result = await admin.rpc("jovan_update_payment_fulfillment", {
        p_order_id: order.id, p_actor_id: user.id, p_action: "deliver", p_reason: null,
      });
      if (result.error) throw Object.assign(new Error("Could not confirm delivery."), { status: 503 });
      if (!result.data) throw Object.assign(new Error("This order cannot be marked delivered while a dispute is open or a payout is processing."), { status: 409 });
      let payout;
      try {
        payout = await releaseOrder(admin, order.id);
      } catch (error) {
        console.error("Could not start delivery-confirmed payout:", error.message);
        await recordTransferFailure(admin, order.id, error.message);
        payout = { status: "pending" };
      }
      return send(res, 200, { success: true, fulfillment_status: "delivered", payout_status: payout.status });
    }

    if (action === "open_dispute" || action === "request_refund") {
      if (!["customer", "vendor"].includes(role) || order.customer_id !== user.id) {
        throw Object.assign(new Error("Only the customer who paid can request help with this order."), { status: 403 });
      }
      const reason = typeof input.reason === "string" ? input.reason.trim() : "";
      if (reason.length < 10 || reason.length > 1000) {
        throw Object.assign(new Error("Explain the issue in 10 to 1,000 characters."), { status: 400 });
      }
      await openDispute(admin, order, user, action === "request_refund" ? "refund" : "delivery", reason);
      return send(res, 200, {
        success: true,
        dispute_status: "open",
        message: "Your request is recorded. Payout is paused while JOVAN reviews the order.",
      });
    }

    if (action === "vendor_response") {
      if (role !== "vendor" || order.vendor_id !== user.id || order.dispute_status !== "open") {
        throw Object.assign(new Error("Only the vendor on an open dispute can respond."), { status: 403 });
      }
      const response = typeof input.response === "string" ? input.response.trim() : "";
      if (response.length < 10 || response.length > 1000) {
        throw Object.assign(new Error("Write a response between 10 and 1,000 characters."), { status: 400 });
      }
      const updated = await admin.from("jovan_payment_orders")
        .update({ vendor_response: response, updated_at: new Date().toISOString() })
        .eq("id", order.id).eq("vendor_id", user.id).eq("dispute_status", "open");
      if (updated.error) throw Object.assign(new Error("Could not save your dispute response."), { status: 503 });
      const dispute = await admin.from("jovan_payment_disputes")
        .update({ vendor_response: response, updated_at: new Date().toISOString() })
        .eq("order_id", order.id).eq("status", "open");
      if (dispute.error) throw Object.assign(new Error("Your response was saved, but the dispute record could not be updated. Contact support."), { status: 503 });
      return send(res, 200, { success: true });
    }

    if (action === "admin_refund") {
      if (role !== "admin") throw Object.assign(new Error("Only an authorized JOVAN administrator can issue a refund."), { status: 403 });
      if (order.payment_status !== "paid" || order.payout_status === "paid" || !order.paystack_transaction_id) {
        throw Object.assign(new Error("This order cannot be refunded automatically after payout or before payment."), { status: 409 });
      }
      const reserved = await admin.rpc("jovan_begin_payment_refund", { p_order_id: order.id });
      if (reserved.error || reserved.data !== true) {
        throw Object.assign(new Error("This order is no longer eligible for an automatic refund."), { status: 409 });
      }
      const refund = await paystack("/refund", {
        method: "POST",
        body: { transaction: order.paystack_transaction_id, amount: Number(order.amount_kobo) },
      });
      return send(res, 200, { success: true, refund_status: refund.status || "pending" });
    }

    if (action === "resolve_dispute") {
      if (role !== "admin") throw Object.assign(new Error("Only an authorized JOVAN administrator can resolve disputes."), { status: 403 });
      const decision = input.decision;
      if (order.dispute_status !== "open" || !["release", "refund", "reject"].includes(decision)) {
        throw Object.assign(new Error("Choose a valid resolution for an open dispute."), { status: 409 });
      }
      if (decision === "refund") {
        if (order.payout_status === "paid" || !order.paystack_transaction_id) {
          throw Object.assign(new Error("This order cannot be refunded automatically after payout."), { status: 409 });
        }
        const reserved = await admin.rpc("jovan_begin_payment_refund", { p_order_id: order.id });
        if (reserved.error || reserved.data !== true) {
          throw Object.assign(new Error("This order is no longer eligible for an automatic refund."), { status: 409 });
        }
        await paystack("/refund", {
          method: "POST",
          body: { transaction: order.paystack_transaction_id, amount: Number(order.amount_kobo) },
        });
        return send(res, 200, { success: true, resolution: "refund_pending" });
      }
      const next = decision === "release"
        ? { dispute_status: "resolved", fulfillment_status: "delivered", payout_status: "pending", auto_release_at: new Date().toISOString() }
        : { dispute_status: "rejected", fulfillment_status: "delivered", payout_status: "pending", auto_release_at: new Date().toISOString() };
      const updated = await admin.from("jovan_payment_orders")
        .update(Object.assign(next, { updated_at: new Date().toISOString() }))
        .eq("id", order.id).eq("dispute_status", "open");
      if (updated.error) throw Object.assign(new Error("Could not save the dispute resolution."), { status: 503 });
      const disputeUpdated = await admin.from("jovan_payment_disputes")
        .update({ status: decision === "reject" ? "rejected" : "resolved", resolution: decision, updated_at: new Date().toISOString() })
        .eq("order_id", order.id).eq("status", "open");
      if (disputeUpdated.error) throw Object.assign(new Error("The order was updated, but its dispute record could not be resolved. Contact support."), { status: 503 });
      let payout;
      try {
        payout = await releaseOrder(admin, order.id);
      } catch (error) {
        console.error("Could not start payout after dispute resolution:", error.message);
        await recordTransferFailure(admin, order.id, error.message);
        payout = { status: "pending" };
      }
      return send(res, 200, { success: true, resolution: decision, payout_status: payout.status });
    }

    throw Object.assign(new Error("This order action is not supported."), { status: 400 });
  } catch (error) {
    return fail(res, error);
  }
};
