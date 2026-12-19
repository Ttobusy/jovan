"use strict";

const dispatchApiRoute = require("../../lib/api/dispatch");
const handlers = {
  availability: require("../../lib/api/payments/availability"),
  initiate: require("../../lib/api/payments/initiate"),
  orders: require("../../lib/api/payments/orders"),
  payouts: require("../../lib/api/payments/payouts"),
  "vendor-checkout-methods": require("../../lib/api/payments/vendor-checkout-methods"),
  "vendor-external-orders": require("../../lib/api/payments/vendor-external-orders"),
  "release-due": require("../../lib/api/payments/release-due"),
  verify: require("../../lib/api/payments/verify"),
};

module.exports = function handler(req, res) {
  return dispatchApiRoute(req, res, "/api/payments/", handlers);
};
