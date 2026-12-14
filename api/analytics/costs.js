"use strict";

const {
  authenticatedUser,
  createAdminClient,
  fail,
  originAllowed,
  readBody,
  send,
} = require("../../lib/payments");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST to save private product costs." });
  if (!originAllowed(req)) return send(res, 403, { error: "This site is not allowed to update product costs." });
  try {
    const { user } = await authenticatedUser(req, ["vendor"]);
    const input = readBody(req, 4000);
    const storeId = typeof input.store_id === "string" ? input.store_id.trim() : "";
    const productId = typeof input.product_id === "string" ? input.product_id.trim() : "";
    if (!storeId || storeId.length > 120 || !productId || productId.length > 120) {
      throw Object.assign(new Error("Choose a valid store product."), { status: 400 });
    }
    const admin = createAdminClient();
    const store = await admin.from("jovan_public_stores").select("store_data")
      .eq("store_id", storeId).eq("owner_id", user.id).is("deleted_at", null).maybeSingle();
    if (store.error) throw Object.assign(new Error("Could not verify the store owner."), { status: 503 });
    if (!store.data) throw Object.assign(new Error("This store is not owned by your account."), { status: 403 });
    const products = Array.isArray(store.data.store_data.products) ? store.data.store_data.products : [];
    const product = products.find(function (item) { return item && item.id === productId; });
    if (!product || product.kind === "service" || String(product.currency || "NGN").toUpperCase() !== "NGN") {
      throw Object.assign(new Error("Cost prices are available for active NGN products only."), { status: 400 });
    }
    if (input.action === "clear") {
      const deleted = await admin.from("jovan_vendor_product_costs")
        .delete().eq("vendor_id", user.id).eq("store_id", storeId).eq("product_id", productId);
      if (deleted.error) throw Object.assign(new Error("Could not remove this cost price."), { status: 503 });
      return send(res, 200, { success: true, cost_kobo: null });
    }
    const cost = Number(input.cost_kobo);
    if (!Number.isSafeInteger(cost) || cost < 0 || cost > 100000000000) {
      throw Object.assign(new Error("Enter a non-negative cost as an integer number of kobo."), { status: 400 });
    }
    const saved = await admin.from("jovan_vendor_product_costs").upsert({
      store_id: storeId,
      product_id: productId,
      vendor_id: user.id,
      cost_kobo: cost,
      updated_at: new Date().toISOString(),
    }, { onConflict: "store_id,product_id" });
    if (saved.error) throw Object.assign(new Error("Could not save this private cost price."), { status: 503 });
    return send(res, 200, { success: true, cost_kobo: cost });
  } catch (error) {
    return fail(res, error);
  }
};
