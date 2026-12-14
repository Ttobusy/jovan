"use strict";

const {
  authenticatedUser,
  createAdminClient,
  fail,
  originAllowed,
  send,
} = require("../../lib/payments");
const { calculateVendorMetrics, percentChange } = require("../../lib/analytics");
const { resolveRange } = require("../../lib/analytics-range");

async function fetchRows(buildQuery) {
  const rows = [];
  for (let offset = 0; offset < 20000; offset += 1000) {
    const result = await buildQuery(offset).range(offset, offset + 999);
    if (result.error) throw new Error(result.error.message || "Analytics data could not be loaded.");
    rows.push.apply(rows, result.data || []);
    if (!result.data || result.data.length < 1000) return rows;
  }
  throw new Error("This date range is too large to calculate safely. Choose a shorter range.");
}

function orderQuery(admin, vendorId, from, to) {
  return admin.from("jovan_payment_orders")
    .select("id,customer_id,items,amount_kobo,commission_kobo,provider_fee_kobo,delivery_fee_kobo,discount_kobo,refund_amount_kobo,delivery_cost_vendor_kobo,payment_status,fulfillment_status,cancelled_at,paid_at,created_at")
    .eq("vendor_id", vendorId)
    .in("payment_status", ["paid", "refunded", "refund_pending"])
    .gte("paid_at", from).lt("paid_at", to)
    .order("paid_at", { ascending: true });
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") return send(res, 405, { error: "Use GET to load vendor analytics." });
  if (!originAllowed(req)) return send(res, 403, { error: "This site is not allowed to access analytics." });
  try {
    const { user } = await authenticatedUser(req, ["vendor"]);
    const range = resolveRange(req.query || {});
    const admin = createAdminClient();
    const [orders, previousOrders, expensesResult, previousExpensesResult, events, storesResult, costsResult] = await Promise.all([
      fetchRows(function () { return orderQuery(admin, user.id, range.from, range.to); }),
      fetchRows(function () { return orderQuery(admin, user.id, range.previous_from, range.previous_to); }),
      admin.from("jovan_vendor_expenses").select("id,amount_kobo,category,note,incurred_on,voided_at")
        .eq("vendor_id", user.id).gte("incurred_on", range.from_date).lte("incurred_on", range.to_date)
        .order("incurred_on", { ascending: false }),
      admin.from("jovan_vendor_expenses").select("id,amount_kobo,category,note,incurred_on,voided_at")
        .eq("vendor_id", user.id).gte("incurred_on", range.previous_from_date)
        .lte("incurred_on", range.previous_to_date).order("incurred_on", { ascending: false }),
      fetchRows(function () { return admin.from("jovan_store_analytics_events").select("event_id,store_id,visitor_key,event_type,product_id,source,occurred_at")
        .eq("vendor_id", user.id).gte("occurred_at", range.from).lt("occurred_at", range.to)
        .order("occurred_at", { ascending: true }); }),
      admin.from("jovan_public_stores").select("store_id,store_category,store_data")
        .eq("owner_id", user.id).is("deleted_at", null),
      admin.from("jovan_vendor_product_costs").select("store_id,product_id,cost_kobo")
        .eq("vendor_id", user.id),
    ]);
    if (expensesResult.error || previousExpensesResult.error || storesResult.error || costsResult.error) {
      throw new Error((expensesResult.error || previousExpensesResult.error || storesResult.error || costsResult.error).message);
    }
    const metrics = calculateVendorMetrics({ orders: orders, events: events, expenses: expensesResult.data || [] });
    const previous = calculateVendorMetrics({ orders: previousOrders, events: [], expenses: previousExpensesResult.data || [] });
    const currentCostKeys = new Set((costsResult.data || []).map(function (item) { return item.store_id + ":" + item.product_id; }));
    const listings = [];
    (storesResult.data || []).forEach(function (store) {
      (Array.isArray(store.store_data && store.store_data.products) ? store.store_data.products : []).forEach(function (product) {
        if (product && product.kind !== "service" && product.id) {
          listings.push({
            product_id: String(product.id),
            store_id: store.store_id,
            name: String(product.name || "Product"),
            category: String(store.store_category || "Other"),
            stock: product.stock == null || product.stock === "" ? null : Number(product.stock),
            missing_cost: !currentCostKeys.has(store.store_id + ":" + product.id),
          });
        }
      });
    });
    const soldIds = new Set(metrics.products.map(function (item) { return item.store_id + ":" + item.product_id; }));
    const costsMissing = listings.filter(function (item) { return item.missing_cost; });
    const lowStock = listings.filter(function (item) { return item.stock != null && item.stock <= 5; });
    const deadStock = listings.filter(function (item) { return item.stock > 0 && !soldIds.has(item.store_id + ":" + item.product_id); });
    const comparison = {
      gross_sales_bps: percentChange(metrics.gross_sales_kobo, previous.gross_sales_kobo),
      order_count_bps: percentChange(metrics.order_count, previous.order_count),
      net_profit_bps: metrics.net_profit_kobo == null || previous.net_profit_kobo == null
        ? null : percentChange(metrics.net_profit_kobo, previous.net_profit_kobo),
    };
    return send(res, 200, {
      range: range,
      metrics: metrics,
      previous_metrics: previous,
      comparison: comparison,
      inventory: {
        low_stock: lowStock,
        dead_stock: deadStock,
        products_missing_cost: costsMissing,
        missing_cost_count: costsMissing.length,
      },
      expenses: expensesResult.data || [],
      store_categories: Array.from(new Set(listings.map(function (item) { return item.category; }))),
    });
  } catch (error) {
    return fail(res, error);
  }
};

module.exports.fetchRows = fetchRows;
