"use strict";

const {
  authenticatedUser,
  createAdminClient,
  fail,
  originAllowed,
  readBody,
  send,
} = require("../../lib/payments");

function validId(value) {
  return typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);
}

module.exports = async function handler(req, res) {
  if (!originAllowed(req)) return send(res, 403, { error: "This site is not allowed to access reviews." });
  try {
    const admin = createAdminClient();
    if (req.method === "GET") {
      const storeId = String(req.query && req.query.store_id || "");
      if (!/^[a-zA-Z0-9_-]{1,120}$/.test(storeId)) throw Object.assign(new Error("Choose a valid store."), { status: 400 });
      const result = await admin.from("jovan_store_reviews")
        .select("id,store_id,rating,body,vendor_reply,created_at")
        .eq("store_id", storeId).order("created_at", { ascending: false }).limit(100);
      if (result.error) throw Object.assign(new Error("Could not load store reviews."), { status: 503 });
      return send(res, 200, { reviews: result.data || [] });
    }
    if (req.method !== "POST") return send(res, 405, { error: "Use GET or POST to access reviews." });
    const { user, role } = await authenticatedUser(req, ["customer", "vendor"]);
    const input = readBody(req, 5000);
    if (input.action === "report") {
      const targetType = String(input.target_type || "");
      const targetId = typeof input.target_id === "string" ? input.target_id : "";
      const targetStoreId = typeof input.store_id === "string" ? input.store_id : null;
      const reason = typeof input.reason === "string" ? input.reason.trim() : "";
      if (!["review", "vendor", "product", "message"].includes(targetType) ||
          !/^[a-zA-Z0-9_-]{1,120}$/.test(targetId) || reason.length < 10 || reason.length > 1000) {
        throw Object.assign(new Error("Choose a valid item and explain the concern in 10 to 1,000 characters."), { status: 400 });
      }
      if (targetType === "product") {
        if (!targetStoreId || !/^[a-zA-Z0-9_-]{1,120}$/.test(targetStoreId)) {
          throw Object.assign(new Error("Choose a valid store listing to report."), { status: 400 });
        }
        const store = await admin.from("jovan_public_stores").select("store_data")
          .eq("store_id", targetStoreId).is("deleted_at", null).maybeSingle();
        if (store.error) throw Object.assign(new Error("Could not verify the reported listing."), { status: 503 });
        const items = [].concat(
          Array.isArray(store.data && store.data.store_data && store.data.store_data.products)
            ? store.data.store_data.products : [],
          Array.isArray(store.data && store.data.store_data && store.data.store_data.portfolio)
            ? store.data.store_data.portfolio : []
        );
        if (!items.some((item) => item && item.id === targetId)) {
          throw Object.assign(new Error("The reported listing is no longer available."), { status: 404 });
        }
      }
      const report = await admin.from("jovan_trust_reports").insert({
        reporter_id: user.id, target_type: targetType, target_id: targetId,
        target_store_id: targetType === "product" ? targetStoreId : null, reason: reason,
      }).select("id,status").single();
      if (report.error) throw Object.assign(new Error("Could not submit this report."), { status: 503 });
      return send(res, 201, { report: report.data });
    }
    if (input.action === "reply") {
      if (role !== "vendor" || !validId(input.review_id)) {
        throw Object.assign(new Error("Only the store's vendor can reply to a review."), { status: 403 });
      }
      const reply = typeof input.reply === "string" ? input.reply.trim() : "";
      if (reply.length < 2 || reply.length > 1000) throw Object.assign(new Error("Write a reply between 2 and 1,000 characters."), { status: 400 });
      const updated = await admin.from("jovan_store_reviews")
        .update({ vendor_reply: reply, updated_at: new Date().toISOString() })
        .eq("id", input.review_id).eq("vendor_id", user.id).select("id,vendor_reply").maybeSingle();
      if (updated.error) throw Object.assign(new Error("Could not save your review reply."), { status: 503 });
      if (!updated.data) throw Object.assign(new Error("This review does not belong to your store."), { status: 403 });
      return send(res, 200, { review: updated.data });
    }
    if (!["customer", "vendor"].includes(role) || !validId(input.order_id)) {
      throw Object.assign(new Error("Only the customer on a completed order can write a verified review."), { status: 403 });
    }
    const rating = Number(input.rating);
    const body = typeof input.body === "string" ? input.body.trim() : "";
    if (!Number.isInteger(rating) || rating < 1 || rating > 5 || body.length > 2000) {
      throw Object.assign(new Error("Choose a 1–5 star rating and a review under 2,000 characters."), { status: 400 });
    }
    const order = await admin.from("jovan_payment_orders")
      .select("id,store_id,vendor_id,payment_status,fulfillment_status")
      .eq("id", input.order_id).eq("customer_id", user.id).maybeSingle();
    if (order.error) throw Object.assign(new Error("Could not verify this order."), { status: 503 });
    if (!order.data || order.data.payment_status !== "paid" ||
        !["delivered", "released"].includes(order.data.fulfillment_status)) {
      throw Object.assign(new Error("Reviews are available after a verified order is delivered."), { status: 403 });
    }
    const saved = await admin.from("jovan_store_reviews").insert({
      order_id: order.data.id,
      store_id: order.data.store_id,
      customer_id: user.id,
      vendor_id: order.data.vendor_id,
      rating: rating,
      body: body,
    }).select("id,store_id,rating,body,vendor_reply,created_at").single();
    if (saved.error) {
      if (saved.error.code === "23505") throw Object.assign(new Error("A review has already been submitted for this order."), { status: 409 });
      throw Object.assign(new Error("Could not save your review."), { status: 503 });
    }
    return send(res, 201, { review: saved.data });
  } catch (error) {
    return fail(res, error);
  }
};
