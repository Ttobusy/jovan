"use strict";

const { send } = require("../../payments");

module.exports = function handler(req, res) {
  if (req.method !== "GET") return send(res, 405, { error: "Use GET to check payment availability." });
  return send(res, 200, {
    available: false,
    payment_model: "vendor_managed",
    message: "JOVAN does not process customer payments. Vendors use their own Paystack payment links or bank accounts.",
  });
};
