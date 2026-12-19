"use strict";

const { originAllowed, send } = require("../../payments");

module.exports = function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST to start checkout." });
  if (!originAllowed(req)) return send(res, 403, { error: "This site is not allowed to start checkout." });
  return send(res, 410, {
    error: "JOVAN-hosted Paystack checkout is retired. Use the vendor payment method shown in the cart.",
  });
};
