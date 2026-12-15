"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const {
  normalizeRequestedItems,
  safePaystackCheckoutUrl,
  validPaystackSignature,
} = require("../lib/payment-utils");
const { claimEvent } = require("../api/payments/webhook");
const { createAdminClient } = require("../lib/payments");
const { buildVendorOrderEmail } = require("../lib/api/payments/vendor-order-email");
const { externalOrderView } = require("../lib/api/payments/vendor-external-orders");

test("explains which server settings are missing for Supabase admin operations", function () {
  const previousUrl = process.env.SUPABASE_URL;
  const previousServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    assert.throws(createAdminClient, {
      status: 503,
      message: /SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY/,
    });
  } finally {
    if (previousUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previousUrl;
    if (previousServiceKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousServiceKey;
  }
});

test("validates Paystack webhook signatures against the exact raw body", function () {
  const body = Buffer.from('{"event":"charge.success","data":{"reference":"jv_example"}}');
  const secret = "test-webhook-secret";
  const signature = crypto.createHmac("sha512", secret).update(body).digest("hex");

  assert.equal(validPaystackSignature(body, signature, secret), true);
  assert.equal(validPaystackSignature(Buffer.from(body.toString() + " "), signature, secret), false);
  assert.equal(validPaystackSignature(body, "bad-signature", secret), false);
  assert.equal(validPaystackSignature(body, signature, ""), false);
});

test("rejects malformed, duplicate, or unreasonable cart items", function () {
  assert.deepEqual(normalizeRequestedItems([{ product_id: "p-1", quantity: "2" }]), [
    { product_id: "p-1", quantity: 2 },
  ]);
  assert.throws(() => normalizeRequestedItems([null]), { status: 400 });
  assert.throws(() => normalizeRequestedItems([
    { product_id: "p-1", quantity: 1 },
    { product_id: "p-1", quantity: 2 },
  ]), { status: 400 });
  assert.throws(() => normalizeRequestedItems([{ product_id: "p-1", quantity: 100 }]), { status: 400 });
});

test("allows only HTTPS checkout URLs on Paystack domains", function () {
  assert.equal(safePaystackCheckoutUrl("https://checkout.paystack.com/abc"), true);
  assert.equal(safePaystackCheckoutUrl("https://evilpaystack.com/abc"), false);
  assert.equal(safePaystackCheckoutUrl("http://checkout.paystack.com/abc"), false);
  assert.equal(safePaystackCheckoutUrl("javascript:alert(1)"), false);
});

test("routes customer payments through private vendor-managed orders", function () {
  function read(relativePath) {
    return fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
  }

  const cartHtml = read("cart.html");
  const cartJs = read("js/cart.js");
  const storeJs = read("js/store.js");
  const transferJs = read("js/transfer.js");
  const verificationJs = read("js/verification.js");
  const legacyCheckoutFunction = read("supabase/functions/jovan-checkout-payment/index.ts");
  const vendorPaymentPage = read("vendor-payment.html");
  const vendorPaymentScript = read("js/vendor-payment.js");
  const externalOrders = read("lib/api/payments/vendor-external-orders.js");
  const sql = read("SUPABASE_PAYMENTS.sql");

  assert.doesNotMatch(cartHtml, /cart-manual-transfer|name="cart-payment-method"/);
  assert.match(cartJs, /api\/payments\/vendor-external-orders/);
  assert.match(cartJs, /vendor-payment\.html\?order_id=/);
  assert.doesNotMatch(cartJs, /api\/payments\/initiate/);
  assert.match(vendorPaymentPage, /PRIVATE ORDER PAYMENT/);
  assert.match(vendorPaymentScript, /report_payment/);
  assert.match(vendorPaymentScript, /Thank you for shopping at/);
  assert.match(vendorPaymentScript, /vendor-payment-share/);
  assert.match(externalOrders, /authenticatedUser\(req, \["customer", "vendor"\]\)/);
  assert.match(externalOrders, /p_vendor_id: user\.id/);
  assert.match(sql, /jovan_confirm_vendor_external_payment/);
  assert.match(sql, /jovan_vendor_checkout_methods/);
  assert.doesNotMatch(transferJs, /vendorAccountNumber|copy-all-transfer/);
  assert.doesNotMatch(verificationJs, /verificationDetails|transferReference/);
  assert.match(legacyCheckoutFunction, /status:\s*410/);
  assert.doesNotMatch(legacyCheckoutFunction, /jovan_store_payment_details/);
});

test("separates vendor customer-payment details from verified payout accounts", function () {
  function read(relativePath) {
    return fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
  }

  const authHtml = read("auth.html");
  const authJs = read("js/auth.js");
  const cartHtml = read("cart.html");
  const cartJs = read("js/cart.js");
  const vendorDashboard = read("js/store.js");
  const vendorWorkspace = read("JOVAN/vendor/jovan-integration.js");
  const authRedirects = read("js/auth.js");

  assert.doesNotMatch(authHtml, /preferredPaymentMethod/);
  assert.doesNotMatch(authJs, /jovan_preferred_payment_method/);
  assert.match(authJs, /over_email_send_rate_limit/);
  assert.match(authJs, /Please stop retrying and try again after the quota resets/);
  assert.doesNotMatch(cartHtml, /name="cart-payment-method"/);
  assert.match(cartJs, /vendorCheckoutMethod\.method/);
  assert.match(vendorWorkspace, /vendor-checkout-method-form/);
  assert.match(vendorDashboard, /vendor-checkout-method-form/);
  assert.match(vendorDashboard, /data-vendor-managed-orders/);
  assert.match(authRedirects, /"vendor-payment\.html"/);
  assert.match(vendorDashboard, /OPay[\s\S]*8144438584/);
  assert.match(vendorDashboard, /Do not transfer that commission again/);
});

test("claims webhook events once and distinguishes processed from in-flight duplicates", async function () {
  function fakeAdmin(status, insertError) {
    return {
      from: function () {
        return {
          insert: async function () { return { error: insertError || null }; },
          select: function () {
            return {
              eq: function () {
                return {
                  maybeSingle: async function () {
                    return { data: status ? { status: status } : null, error: null };
                  },
                };
              },
            };
          },
        };
      },
    };
  }

  assert.equal(await claimEvent(fakeAdmin(null), "charge.success:1", "charge.success"), true);
  assert.equal(await claimEvent(fakeAdmin("processed", { code: "23505" }), "charge.success:1", "charge.success"), false);
  assert.equal(await claimEvent(fakeAdmin("processing", { code: "23505" }), "charge.success:1", "charge.success"), null);
});

test("renders vendor order notifications with escaped customer and product details", function () {
  const message = buildVendorOrderEmail({
    items: [{ name: "<script>alert(1)</script>", quantity: 2, line_total_kobo: 250000 }],
    customer_name: "Customer <One>",
    customer_email: "buyer@example.test",
    customer_phone: "+2348000000000",
    delivery_address: "12 Example Road",
    amount_kobo: 250000,
    currency: "NGN",
    reference: "jv_example",
  }, "JOVAN\r\nInjected subject", "https://jovan.app/stores/example");

  assert.match(message.subject, /^New verified order for JOVAN Injected subject$/);
  assert.doesNotMatch(message.subject, /[\r\n]/);
  assert.match(message.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(message.html, /Customer &lt;One&gt;/);
  assert.match(message.text, /buyer@example\.test/);
  assert.match(message.html, /Payment has been confirmed by Paystack/);

  const vendorConfirmed = buildVendorOrderEmail({
    payment_method: "bank_transfer",
    vendor_payment_status: "vendor_confirmed",
    items: [{ name: "Product", quantity: 1, line_total_kobo: 250000 }],
    customer_name: "Customer",
    customer_email: "buyer@example.test",
    amount_kobo: 250000,
    currency: "NGN",
    reference: "jve_example",
  }, "JOVAN store", "https://jovan.app/stores/example");
  assert.match(vendorConfirmed.subject, /^New vendor-confirmed order/);
  assert.match(vendorConfirmed.text, /vendor marked this customer-reported payment as received/i);
  assert.match(vendorConfirmed.text, /JOVAN did not process or independently verify it/i);
  assert.doesNotMatch(vendorConfirmed.text, /Payment confirmed by Paystack/);
});
