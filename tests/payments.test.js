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

test("retires unverified direct-transfer checkout and confirmation paths", function () {
  function read(relativePath) {
    return fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
  }

  const cartHtml = read("cart.html");
  const cartJs = read("js/cart.js");
  const storeJs = read("js/store.js");
  const transferJs = read("js/transfer.js");
  const verificationJs = read("js/verification.js");
  const legacyCheckoutFunction = read("supabase/functions/jovan-checkout-payment/index.ts");

  assert.doesNotMatch(cartHtml, /cart-manual-transfer/);
  assert.doesNotMatch(cartJs, /createBankTransferOrders|checkoutByManualTransfer|insertSupabaseOrders/);
  assert.doesNotMatch(storeJs, /storePaymentDetails|Awaiting bank transfer/);
  assert.doesNotMatch(transferJs, /vendorAccountNumber|copy-all-transfer/);
  assert.doesNotMatch(verificationJs, /verificationDetails|transferReference/);
  assert.match(legacyCheckoutFunction, /status:\s*410/);
  assert.doesNotMatch(legacyCheckoutFunction, /jovan_store_payment_details/);
});

test("saves customer payment preferences and keeps vendor transfers outside verified checkout", function () {
  function read(relativePath) {
    return fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
  }

  const authHtml = read("auth.html");
  const authJs = read("js/auth.js");
  const cartHtml = read("cart.html");
  const cartJs = read("js/cart.js");
  const vendorDashboard = read("js/store.js");

  assert.match(authHtml, /name="preferredPaymentMethod" value="paystack" checked/);
  assert.match(authHtml, /name="preferredPaymentMethod" value="direct_transfer"/);
  assert.match(authJs, /jovan_preferred_payment_method:\s*role === "customer"\s*\?\s*preferredPaymentMethod/);
  assert.match(authJs, /preferredPaymentMethod:\s*role === "customer"/);
  assert.match(authJs, /over_email_send_rate_limit/);
  assert.match(authJs, /Please stop retrying and try again after the quota resets/);
  assert.match(cartHtml, /name="cart-payment-method"/);
  assert.match(cartJs, /currentUser\.preferredPaymentMethod/);
  assert.match(cartJs, /location\.assign\("\/stores\/" \+ encodeURIComponent\(storeIds\[0\]\)\)/);
  assert.doesNotMatch(cartJs, /api\/payments\/direct-transfer/);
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
});
