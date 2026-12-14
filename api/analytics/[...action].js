"use strict";

const dispatchApiRoute = require("../../lib/api/dispatch");
const handlers = {
  admin: require("../../lib/api/analytics/admin"),
  costs: require("../../lib/api/analytics/costs"),
  events: require("../../lib/api/analytics/events"),
  expenses: require("../../lib/api/analytics/expenses"),
  "platform-costs": require("../../lib/api/analytics/platform-costs"),
  vendor: require("../../lib/api/analytics/vendor"),
};

module.exports = function handler(req, res) {
  return dispatchApiRoute(req, res, "/api/analytics/", handlers);
};
