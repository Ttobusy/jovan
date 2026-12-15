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

  test("store retirement uses the service-role database function", function () {
    const fs = require("node:fs");
    const path = require("node:path");
    const api = fs.readFileSync(path.join(__dirname, "..", "api", "account", "delete.js"), "utf8");
    const sql = fs.readFileSync(path.join(__dirname, "..", "SUPABASE_STORE_DELETE.sql"), "utf8");

    assert.match(api, /rpc\("jovan_retire_vendor_store"/);
    assert.match(sql, /create or replace function public\.jovan_retire_vendor_store/);
    assert.match(sql, /grant execute on function public\.jovan_retire_vendor_store\(text, uuid\) to service_role/);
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
