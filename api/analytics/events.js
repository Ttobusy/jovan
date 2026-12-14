"use strict";

const crypto = require("node:crypto");
const {
  authenticatedUser,
  createAdminClient,
  fail,
  originAllowed,
  readBody,
  send,
} = require("../../lib/payments");

const EVENT_TYPES = new Set(["store_visit", "product_view", "add_to_cart", "checkout_started", "order_paid"]);
const BOT = /bot|crawler|spider|slurp|headless|lighthouse|uptime|monitor/i;

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST to record an analytics event." });
  if (!originAllowed(req)) return send(res, 403, { error: "This site is not allowed to record analytics." });
  try {
    const input = readBody(req, 4000);
    const eventId = typeof input.event_id === "string" ? input.event_id : "";
    const storeId = typeof input.store_id === "string" ? input.store_id.trim() : "";
    const visitorKey = typeof input.visitor_key === "string" ? input.visitor_key : "";
    const eventType = typeof input.event_type === "string" ? input.event_type : "";
    const productId = typeof input.product_id === "string" ? input.product_id.slice(0, 120) : null;
    if (!/^[0-9a-f-]{36}$/i.test(eventId) || !storeId || storeId.length > 120 ||
        !/^[0-9a-f]{64}$/.test(visitorKey) || !EVENT_TYPES.has(eventType) ||
        (eventType === "product_view" && !productId)) {
      throw Object.assign(new Error("Analytics event is incomplete."), { status: 400 });
    }
    if (input.consent !== true || input.consent_version !== "2026-12-13") {
      return send(res, 200, { accepted: false, reason: "consent_required" });
    }
    if (BOT.test(String(req.headers["user-agent"] || ""))) {
      return send(res, 200, { accepted: false, reason: "automated_traffic" });
    }
    const admin = createAdminClient();
    const store = await admin.from("jovan_public_stores").select("owner_id")
      .eq("store_id", storeId).is("deleted_at", null).maybeSingle();
    if (store.error) throw Object.assign(new Error("Could not confirm the storefront."), { status: 503 });
    if (!store.data || !store.data.owner_id) return send(res, 200, { accepted: false });

    let user = null;
    if (req.headers.authorization) {
      const identity = await authenticatedUser(req, ["vendor", "customer"]);
      user = identity.user;
      if (user.id === store.data.owner_id) return send(res, 200, { accepted: false, reason: "vendor_own_store" });
    }
    let orderId = null;
    if (eventType === "order_paid") {
      if (!user || typeof input.order_id !== "string" || !/^[0-9a-f-]{36}$/i.test(input.order_id)) {
        throw Object.assign(new Error("Sign in to record a verified purchase event."), { status: 401 });
      }
      const order = await admin.from("jovan_payment_orders").select("id,customer_id,vendor_id,store_id,payment_status")
        .eq("id", input.order_id).eq("customer_id", user.id).eq("store_id", storeId)
        .in("payment_status", ["paid", "refunded"]).maybeSingle();
      if (order.error) throw Object.assign(new Error("Could not verify this completed purchase."), { status: 503 });
      if (!order.data) throw Object.assign(new Error("This is not a verified purchase for this store."), { status: 403 });
      orderId = order.data.id;
    }

    const visitorHash = crypto.createHash("sha256").update(visitorKey).digest("hex");
    const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const recent = await admin.from("jovan_store_analytics_events").select("event_id", { count: "exact", head: true })
      .eq("store_id", storeId).eq("visitor_key", visitorHash).gte("occurred_at", since);
    if (recent.error) throw Object.assign(new Error("Could not check the analytics event limit."), { status: 503 });
    if ((recent.count || 0) >= 60) return send(res, 429, { error: "Too many analytics events. Try again later." });
    const sourceInput = String(input.source || "").toLowerCase();
    const source = ["search", "social", "referral", "jovan"].includes(sourceInput) ? sourceInput : "direct";
    const inserted = await admin.from("jovan_store_analytics_events").insert({
      event_id: eventId,
      store_id: storeId,
      vendor_id: store.data.owner_id,
      visitor_key: visitorHash,
      event_type: eventType,
      product_id: productId,
      source: source,
      order_id: orderId,
    });
    if (inserted.error && inserted.error.code !== "23505") {
      throw Object.assign(new Error("Could not save this analytics event."), { status: 503 });
    }
    return send(res, 200, { accepted: true });
  } catch (error) {
    return fail(res, error);
  }
};
