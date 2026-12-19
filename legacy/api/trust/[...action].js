"use strict";

const dispatchApiRoute = require("../../lib/api/dispatch");
const handlers = {
  admin: require("../../lib/api/trust/admin"),
  reviews: require("../../lib/api/trust/reviews"),
  verification: require("../../lib/api/trust/verification"),
};

module.exports = function handler(req, res) {
  return dispatchApiRoute(req, res, "/api/trust/", handlers);
};
