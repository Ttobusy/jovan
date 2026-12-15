"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

function read(file) {
  return fs.readFileSync(path.join(__dirname, "..", file), "utf8");
}

test("customer dashboard explains vendor-managed payment information", function () {
  const page = read("customer-dashboard.html");
  const store = read("js/store.js");
  const app = read("js/app.js");
  const auth = read("js/auth.js");

  assert.match(page, /id="dashboard-tabs"/);
  assert.match(page, /id="dashboard-content"/);
  assert.match(store, /\["payments", "Payment accounts", "Add or edit your Paystack or transfer account"\]/);
  assert.doesNotMatch(store, /jovan_preferred_payment_method/);
  assert.match(store, /Payment instructions are not shown on public storefronts/);
  assert.match(store, /JOVAN does not process, hold, or independently verify/);
  assert.match(store, /customer-payment-method-form/);
  assert.match(store, /My Paystack account/);
  assert.match(store, /My direct transfer account/);
  assert.match(store, /get_customer_payment_method/);
  assert.match(app, /user\.role === "customer" \? "customer-dashboard\.html"/);
  assert.match(auth, /"customer-dashboard\.html"\]/);
});

test("vendor account deletion can verify storefront ownership when the trusted role claim is absent", function () {
  const deletion = read("api/account/delete.js");

  assert.match(deletion, /authenticatedUser\(req, null\)/);
  assert.match(deletion, /from\("jovan_public_stores"\)[\s\S]*?eq\("owner_id", authenticated\.user\.id\)/);
  assert.match(deletion, /vendorMfaSatisfied\(accountResult\.data\.user\.factors \|\| \[\], tokenAssuranceLevel\(req\)\)/);
  assert.match(deletion, /if \(!Array\.isArray\(ownedStores\.data\) \|\| ownedStores\.data\.length === 0\) throw error/);
});
