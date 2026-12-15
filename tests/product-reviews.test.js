"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const reviewApi = require("../lib/api/trust/reviews");

const { isReviewableOrder, reviewablePurchasedProduct, validProductId } = reviewApi._test;

test("accepts reviews only for paid, delivered or released orders", function () {
  const order = {
    payment_status: "paid",
    fulfillment_status: "delivered",
    items: [{ product_id: "product-1", reviews_enabled: true }],
  };

  assert.ok(isReviewableOrder(order));
  assert.ok(reviewablePurchasedProduct(order, "product-1"));
  assert.equal(reviewablePurchasedProduct(order, "product-2"), null);
  assert.equal(reviewablePurchasedProduct(Object.assign({}, order, { payment_status: "pending" }), "product-1"), null);
  assert.equal(reviewablePurchasedProduct(Object.assign({}, order, { fulfillment_status: "processing" }), "product-1"), null);
  assert.equal(reviewablePurchasedProduct({
    payment_status: "paid",
    fulfillment_status: "released",
    items: [{ product_id: "product-1", reviews_enabled: false }],
  }, "product-1"), null);
  assert.ok(reviewablePurchasedProduct({
    payment_status: "paid",
    fulfillment_status: "released",
    items: [{ product_id: "legacy-product" }],
  }, "legacy-product"), "older order snapshots remain eligible by default");
});

test("validates product review identifiers", function () {
  assert.equal(validProductId("listing-123"), true);
  assert.equal(validProductId(""), false);
  assert.equal(validProductId("x".repeat(121)), false);
  assert.equal(validProductId(null), false);
});

test("connects review settings, customer dashboard, and direct marketplace store visits", function () {
  function read(relativePath) {
    return fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
  }

  const storeJs = read("js/store.js");
  const paymentSql = read("SUPABASE_PAYMENTS.sql");
  const trustSql = read("SUPABASE_TRUST.sql");
  const helpJs = read("js/ai.js");

  assert.match(storeJs, /Allow verified-purchase reviews/);
  assert.match(storeJs, /data-product-review-form/);
  assert.match(storeJs, /ratingLink\.textContent = "Reviews unavailable"/);
  assert.match(storeJs, /store\.html\?store=/);
  assert.match(paymentSql, /'reviews_enabled',\s*coalesce\(v_product -> 'reviewsEnabled', 'true'::jsonb\) <> 'false'::jsonb/);
  assert.match(trustSql, /jovan_store_reviews_order_product_idx/);
  assert.match(helpJs, /open the vendor's storefront directly/);
});
