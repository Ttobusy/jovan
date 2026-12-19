(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.JovanMoney = api;
}(typeof globalThis === "object" ? globalThis : this, function () {
  "use strict";

  function toKobo(naira) {
    const value = String(naira == null ? "" : naira).trim();
    if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value)) {
      throw new Error("Enter a non-negative NGN amount with no more than two decimal places.");
    }
    const parts = value.split(".");
    const kobo = Number(parts[0]) * 100 + Number((parts[1] || "").padEnd(2, "0"));
    if (!Number.isSafeInteger(kobo)) throw new Error("The amount is too large.");
    return kobo;
  }

  function formatKobo(value, options) {
    if (!Number.isSafeInteger(Number(value))) throw new Error("Kobo amount must be a safe integer.");
    return new Intl.NumberFormat("en-NG", Object.assign({
      style: "currency",
      currency: "NGN",
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }, options || {})).format(Number(value) / 100);
  }

  function roundRatio(numerator, denominator) {
    if (!Number.isSafeInteger(Number(numerator)) || !Number.isSafeInteger(Number(denominator)) || Number(denominator) <= 0) {
      throw new Error("A valid integer ratio is required.");
    }
    const n = BigInt(numerator);
    const d = BigInt(denominator);
    const rounded = n < 0n ? -((-n + d / 2n) / d) : (n + d / 2n) / d;
    const result = Number(rounded);
    if (!Number.isSafeInteger(result)) throw new Error("Rounded amount is too large.");
    return result;
  }

  return { toKobo: toKobo, formatKobo: formatKobo, roundRatio: roundRatio };
}));
