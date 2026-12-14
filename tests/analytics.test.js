"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { calculateVendorMetrics, percentChange } = require("../lib/analytics");
const { formatKobo, roundRatio, toKobo } = require("../lib/money");
const { resolveRange } = require("../lib/analytics-range");

const sampleOrders = Array.from({ length: 10 }, function (_, index) {
  return {
    id: "order-" + (index + 1),
    customer_id: index < 5 ? "customer-a" : "customer-b",
    payment_status: "paid",
    paid_at: "2026-12-" + String(index + 1).padStart(2, "0") + "T12:00:00.000Z",
    amount_kobo: 10000,
    discount_kobo: index === 0 ? 1000 : 0,
    refund_amount_kobo: index === 1 ? 2000 : 0,
    commission_kobo: 1600,
    provider_fee_kobo: 100,
    delivery_cost_vendor_kobo: 200,
    items: [{
      product_id: "product-a",
      name: "Sample product",
      quantity: 1,
      unit_price_kobo: 10000,
      line_total_kobo: 10000,
      commission_category: "others",
      commission_rate_bps: 1600,
      cost_at_purchase_kobo: 3000,
    }],
  };
});

test("calculates NGN vendor metrics from ten real-order records", function () {
  const result = calculateVendorMetrics({
    orders: sampleOrders,
    expenses: [
      { amount_kobo: 500, category: "packaging" },
      { amount_kobo: 300, category: "transport" },
    ],
    events: [
      { visitor_key: "visitor-a", event_type: "store_visit", source: "search" },
      { visitor_key: "visitor-b", event_type: "store_visit", source: "social" },
      { visitor_key: "visitor-a", event_type: "order_paid", source: "search" },
      { visitor_key: "visitor-b", event_type: "order_paid", source: "social" },
    ],
  });

  assert.equal(result.gross_sales_kobo, 100000);
  assert.equal(result.net_revenue_kobo, 97000);
  assert.equal(result.cogs_known_kobo, 30000);
  assert.equal(result.gross_profit_kobo, 67000);
  assert.equal(result.gross_margin_bps, 6907);
  assert.equal(result.net_profit_kobo, 47520);
  assert.equal(result.commission_kobo, 15680);
  assert.equal(result.order_count, 10);
  assert.equal(result.average_order_value_kobo, 10000);
  assert.equal(result.repeat_customer_rate_bps, 10000);
  assert.equal(result.customer_lifetime_value_kobo, 50000);
  assert.equal(result.refund_rate_bps, 200);
  assert.equal(result.conversion_bps, 10000);
  assert.equal(result.top_products_by_profit[0].profit_kobo, 48320);
});

test("excludes unpaid and cancelled orders and keeps same product IDs from separate stores distinct", function () {
  const first = Object.assign({}, sampleOrders[0], { store_id: "store-a" });
  const second = Object.assign({}, sampleOrders[1], { store_id: "store-b", commission_kobo: 0 });
  const unpaid = Object.assign({}, sampleOrders[2], { payment_status: "pending" });
  const cancelled = Object.assign({}, sampleOrders[3], { cancelled_at: "2026-12-04T00:00:00.000Z" });
  const result = calculateVendorMetrics({ orders: [first, second, unpaid, cancelled] });
  assert.equal(result.order_count, 2);
  assert.equal(result.gross_sales_kobo, 20000);
  assert.equal(result.products.length, 2);
  assert.notEqual(result.products[0].store_id, result.products[1].store_id);
});

test("does not report profit as complete when any sold product lacks a cost snapshot", function () {
  const order = Object.assign({}, sampleOrders[0], {
    items: [Object.assign({}, sampleOrders[0].items[0], { cost_at_purchase_kobo: null })],
  });
  const result = calculateVendorMetrics({ orders: [order] });
  assert.equal(result.cogs_complete, false);
  assert.equal(result.gross_profit_kobo, null);
  assert.equal(result.net_profit_kobo, null);
  assert.equal(result.missing_cost_product_count, 1);
});

test("uses integer kobo conversion and rounding", function () {
  assert.equal(toKobo("1250000"), 125000000);
  assert.equal(toKobo("12.35"), 1235);
  assert.equal(formatKobo(125000000), "₦1,250,000");
  assert.equal(roundRatio(1, 3), 0);
  assert.equal(roundRatio(2, 3), 1);
  assert.throws(function () { return toKobo("12.345"); });
});

test("returns null comparison when there is no comparable prior-period activity", function () {
  assert.equal(percentChange(0, 0), 0);
  assert.equal(percentChange(100, 0), null);
  assert.equal(percentChange(150, 100), 5000);
});

test("resolves dashboard periods using Nigeria local day boundaries", function () {
  const range = resolveRange({ range: "today" }, "2026-12-13T23:30:00.000Z");
  assert.equal(range.from, "2026-12-13T23:00:00.000Z");
  assert.equal(range.from_date, "2026-12-14");
  assert.equal(range.to_date, "2026-12-14");
  assert.throws(function () {
    resolveRange({ range: "custom", from: "2026-02-30", to: "2026-03-01" }, "2026-12-14T00:00:00.000Z");
  }, /valid date range/);
});
