"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { findOutstandingVendorOrders } = require("../api/account/delete");

function queryResult(data) {
  return {
    select: function () { return this; },
    eq: function () { return this; },
    in: function () { return this; },
    limit: async function () { return { data: data, error: null }; },
  };
}

test("vendor-confirmed external payments do not block account deletion", async function () {
  let call = 0;
  const admin = {
    from: function (table) {
      if (table !== "jovan_payment_orders") throw new Error("Unexpected table");
      call += 1;
      return queryResult(call === 1 ? [{
        id: "order-1",
        payment_method: "bank_transfer",
        vendor_payment_status: "vendor_confirmed",
      }] : []);
    },
  };

  assert.equal(await findOutstandingVendorOrders(admin, "vendor-1"), false);
});

test("unreported external payments still block account deletion", async function () {
  let call = 0;
  const admin = {
    from: function () {
      call += 1;
      return queryResult(call === 1 ? [{
        id: "order-1",
        payment_method: "vendor_paystack_link",
        vendor_payment_status: "awaiting_payment",
      }] : []);
    },
  };

  assert.equal(await findOutstandingVendorOrders(admin, "vendor-1"), true);
});
