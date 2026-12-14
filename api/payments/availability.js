"use strict";

const { send, siteUrl } = require("../../lib/payments");

module.exports = function handler(req, res) {
  if (req.method !== "GET") return send(res, 405, { error: "Use GET to check payment availability." });
  try {
    const url = siteUrl();
    return send(res, 200, {
      available: process.env.JOVAN_PAYMENTS_ENABLED === "true" &&
        Boolean(process.env.PAYSTACK_SECRET_KEY) &&
        Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY),
      site: url,
    });
  } catch (error) {
    return send(res, 503, { available: false, error: error.message });
  }
};
