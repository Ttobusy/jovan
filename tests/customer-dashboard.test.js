"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

function read(file) {
  return fs.readFileSync(path.join(__dirname, "..", file), "utf8");
}

test("customer dashboard exposes and securely saves payment preferences", function () {
  const page = read("customer-dashboard.html");
  const store = read("js/store.js");
  const app = read("js/app.js");
  const auth = read("js/auth.js");

  assert.match(page, /id="dashboard-tabs"/);
  assert.match(page, /id="dashboard-content"/);
  assert.match(store, /\["payments", "Payment preferences", "Choose how to pay at checkout"\]/);
  assert.match(store, /auth\.updateUser\(\{\s*data:\s*\{\s*jovan_preferred_payment_method:\s*method/);
  assert.match(store, /Do not enter bank details here/);
  assert.match(store, /not verified, recorded as paid orders, or covered by JOVAN order support/);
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
