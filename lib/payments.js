"use strict";

const { createClient } = require("@supabase/supabase-js");

const DEFAULT_SITE_URL = "https://jovanon.vercel.app";

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.end(JSON.stringify(body));
}

function siteUrl() {
  const value = process.env.JOVAN_SITE_URL || DEFAULT_SITE_URL;
  const parsed = new URL(value);
  if (parsed.protocol !== "https:") throw new Error("JOVAN_SITE_URL must use HTTPS.");
  return parsed.origin;
}

function originAllowed(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch (_) {
    return false;
  }
  if (parsed.protocol !== "https:" || parsed.origin !== origin) return false;
  const configuredOrigins = [
    siteUrl(),
    DEFAULT_SITE_URL,
    ...(process.env.JOVAN_ALLOWED_ORIGINS || "")
      .split(",").map((item) => item.trim()).filter(Boolean),
  ].map(function (value) {
    try { return new URL(value).origin; } catch (_) { return ""; }
  });
  if (configuredOrigins.includes(parsed.origin)) return true;
  return /^jovanon(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(parsed.hostname);
}

function readBody(req, maxBytes) {
  let value = req.body;
  if (Buffer.isBuffer(value)) value = value.toString("utf8");
  if (typeof value === "string") {
    if (Buffer.byteLength(value, "utf8") > (maxBytes || 24000)) {
      throw Object.assign(new Error("Request is too large."), { status: 413 });
    }
    try { value = JSON.parse(value); } catch (_) {
      throw Object.assign(new Error("Request body must be valid JSON."), { status: 400 });
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Buffer.byteLength(JSON.stringify(value), "utf8") > (maxBytes || 24000)) {
    throw Object.assign(new Error("Request body must be a small JSON object."), { status: 400 });
  }
  return value;
}

function createAdminClient() {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw Object.assign(new Error("Server-side Supabase admin access is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel, then redeploy."), { status: 503 });
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function vendorMfaSatisfied(factors, assuranceLevel) {
  const verifiedTotp = (Array.isArray(factors) ? factors : []).some((factor) =>
    factor.factor_type === "totp" && factor.status === "verified"
  );
  return !verifiedTotp || assuranceLevel === "aal2";
}

async function authenticatedUser(req, roles) {
  const match = String(req.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
  if (!match) throw Object.assign(new Error("Sign in to continue."), { status: 401 });
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw Object.assign(new Error("Payment authentication is not configured."), { status: 503 });
  const client = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const result = await client.auth.getUser(match[1]);
  if (result.error || !result.data.user) {
    throw Object.assign(new Error("Your session is invalid. Sign in again."), { status: 401 });
  }
  const user = result.data.user;
  if (!user.email || !user.email_confirmed_at) {
    throw Object.assign(new Error("Verify your email address before using JOVAN account features."), {
      status: 403,
      code: "email_not_confirmed",
    });
  }
  const trustedRole = user.app_metadata && user.app_metadata.role;
  const isAdmin = trustedRole === "admin" || Boolean(user.app_metadata && user.app_metadata.is_admin === true);
  if (roles && !roles.includes(trustedRole) &&
      !(roles.includes("admin") && isAdmin)) {
    throw Object.assign(new Error("Your account is not permitted to do that."), { status: 403 });
  }
  if (trustedRole === "vendor" && roles && roles.includes("vendor")) {
    const admin = createAdminClient();
    const accountResult = await admin.auth.admin.getUserById(user.id);
    if (accountResult.error || !accountResult.data.user) {
      throw Object.assign(new Error("Could not verify vendor security settings."), { status: 503 });
    }
    const factors = accountResult.data.user.factors || [];
    const payload = String(match[1]).split(".")[1] || "";
    let claims;
    try {
      const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
      claims = JSON.parse(Buffer.from(base64, "base64").toString("utf8"));
    } catch (_) {
      throw Object.assign(new Error("Your session could not be verified. Sign in again."), { status: 401 });
    }
    if (!vendorMfaSatisfied(factors, claims.aal)) {
        throw Object.assign(new Error("Complete two-factor sign-in to continue."), {
          status: 403,
          code: "mfa_required",
        });
    }
  }
  return { user, role: isAdmin ? "admin" : trustedRole || "" };
}

function paymentsEnabled() {
  return process.env.JOVAN_PAYMENTS_ENABLED === "true" &&
    Boolean(
      process.env.PAYSTACK_SECRET_KEY &&
      process.env.SUPABASE_URL &&
      process.env.SUPABASE_ANON_KEY &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );
}

async function paystack(path, options) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) throw Object.assign(new Error("Paystack is not configured on the server."), { status: 503 });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch("https://api.paystack.co" + path, {
      method: (options && options.method) || "GET",
      headers: {
        Authorization: "Bearer " + secret,
        "Content-Type": "application/json",
      },
      body: options && options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    let data;
    try { data = await response.json(); } catch (_) { data = null; }
    if (!response.ok || !data || data.status !== true) {
      const error = new Error(data && data.message || "Paystack could not complete the request.");
      error.status = response.status >= 400 && response.status < 500 ? 502 : 503;
      throw error;
    }
    return data.data;
  } finally {
    clearTimeout(timer);
  }
}

function fail(res, error) {
  const status = Number(error && error.status) || 500;
  if (status >= 500) console.error("JOVAN payment request failed:", error && error.message);
  send(res, status, {
    error: status >= 500 && status !== 503
      ? "Payment service could not complete the request. Try again shortly."
      : (error && error.message || "Payment request failed."),
    ...(error && error.code ? { code: error.code } : {}),
  });
}

module.exports = {
  authenticatedUser,
  createAdminClient,
  fail,
  originAllowed,
  paystack,
  paymentsEnabled,
  readBody,
  send,
  siteUrl,
  vendorMfaSatisfied,
};
