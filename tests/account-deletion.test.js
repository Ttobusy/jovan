"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  createPinRecord,
  findOutstandingVendorOrders,
  pinMatches,
  dashboardPinMetadata,
  customerPaymentMethodView,
  setCustomerPaymentMethod,
  retireVendorStore,
} = require("../api/account/delete");

function queryResult(data) {
  return {
    select: function () { return this; },
    eq: function () { return this; },
    neq: function () { return this; },
    in: function () { return this; },
    not: function () { return this; },
    limit: async function () { return { data: data, error: null }; },
  };
}

test("vendor-confirmed external payments do not block account deletion", async function () {
  const admin = {
    from: function (table) {
      if (table !== "jovan_payment_orders") throw new Error("Unexpected table");
      return queryResult([]);
    },
  };

  assert.equal(await findOutstandingVendorOrders(admin, "vendor-1"), false);
});

test("unreported external payments still block account deletion", async function () {
  const admin = {
    from: function () {
      return queryResult([{
        id: "order-1",
      }]);
    },
  };

  assert.equal(await findOutstandingVendorOrders(admin, "vendor-1"), true);
});

test("dashboard PIN is salted and never matches plaintext input", function () {
  const record = createPinRecord("4821");
  assert.equal(record.pin_salt.length, 32);
  assert.equal(record.pin_hash.length, 128);
  assert.equal(record.pin_hash.includes("4821"), false);
  assert.equal(pinMatches("4821", record), true);
  assert.equal(pinMatches("4822", record), false);
  assert.throws(function () { createPinRecord("123"); }, { status: 400 });
  assert.deepEqual(dashboardPinMetadata({
    app_metadata: {
      jovan_dashboard_pin_salt: record.pin_salt,
      jovan_dashboard_pin_hash: record.pin_hash,
    },
  }), { pin_salt: record.pin_salt, pin_hash: record.pin_hash });
});

test("store retirement uses the service-role client without an RPC dependency", async function () {
  const calls = [];
  const admin = {
    from: function (table) {
      calls.push(table);
      return {
        select: function () { return this; },
        eq: function () { return this; },
        neq: function () { return this; },
        is: function () { return this; },
        or: function () { return this; },
        not: function () { return this; },
        in: function () { return this; },
        limit: async function () { return { data: [], error: null }; },
        maybeSingle: async function () {
          return { data: { store_id: "store-1", owner_id: "vendor-1", deleted_at: null }, error: null };
        },
        update: function () {
          return {
            eq: function () { return this; },
            is: function () { return this; },
            select: function () { return this; },
            then: function (resolve) { return Promise.resolve(resolve({ data: [{ store_id: "store-1" }], error: null })); },
          };
        },
        delete: function () {
          return {
            eq: function () { return this; },
            then: function (resolve) { return Promise.resolve(resolve({ data: null, error: null })); },
          };
        },
      };
    },
    storage: {
      from: function () {
        return {
          list: async function () { return { data: [], error: null }; },
        };
      },
    },
  };

  const result = await retireVendorStore(admin, "vendor-1", "store-1");
  assert.deepEqual(result, { store_id: "store-1", already_retired: false });
  assert.equal(calls.includes("jovan_public_stores"), true);
  assert.equal(calls.includes("jovan_store_payment_details"), true);
});

test("account deletion reports a confirmed deletion and best-effort cleanup warnings", function () {
  const fs = require("node:fs");
  const path = require("node:path");
  const api = fs.readFileSync(path.join(__dirname, "..", "api", "account", "delete.js"), "utf8");

  assert.match(api, /account_deleted:\s*true/);
  assert.match(api, /cleanup_warnings:\s*cleanupWarnings/);
  assert.match(api, /removeAccountFiles\(admin, user\.id\)/);
});

test("customer payment account details are validated and returned without extra fields", async function () {
  let saved;
  const admin = {
    from: function () {
      return {
        upsert: function (record) {
          saved = record;
          return {
            select: function () { return this; },
            single: async function () { return { data: record, error: null }; },
          };
        },
      };
    },
  };
  const result = await setCustomerPaymentMethod(admin, "customer-1", {
    method: "direct_transfer",
    bank_name: "Example Bank",
    account_name: "Example Customer",
    account_number: "1234567890",
  });

  assert.equal(saved.customer_id, "customer-1");
  assert.equal(result.account_number, "1234567890");
  assert.equal(result.paystack_url, "");
  assert.deepEqual(customerPaymentMethodView(null), null);
  await assert.rejects(
    setCustomerPaymentMethod(admin, "customer-1", { method: "direct_transfer", account_number: "123" }),
    { status: 400 }
  );
});
