"use strict";

const crypto = require("node:crypto");

function validPaystackSignature(rawBody, signature, secret) {
  if (!Buffer.isBuffer(rawBody) || !signature || !secret || !/^[a-f0-9]{128}$/i.test(signature)) return false;
  const expected = crypto.createHmac("sha512", secret).update(rawBody).digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

function normalizeRequestedItems(items) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 30) {
    throw Object.assign(new Error("Choose one or more products."), { status: 400 });
  }
  const normalized = items.map((item) => ({
    product_id: item && typeof item === "object" && typeof item.product_id === "string"
      ? item.product_id.trim() : "",
    quantity: item && typeof item === "object" ? Number(item.quantity) : 0,
  }));
  if (normalized.some((item) => !item.product_id || item.product_id.length > 120 ||
      !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) ||
      new Set(normalized.map((item) => item.product_id)).size !== normalized.length) {
    throw Object.assign(new Error("The selected products or quantities are invalid."), { status: 400 });
  }
  return normalized;
}

function safePaystackCheckoutUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /(^|\.)paystack\.com$/i.test(url.hostname);
  } catch (_) {
    return false;
  }
}

module.exports = { normalizeRequestedItems, safePaystackCheckoutUrl, validPaystackSignature };
