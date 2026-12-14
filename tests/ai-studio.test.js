"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const aiStudio = require("../api/ai-studio");
const { validateAction, usageResponse, paymentInstructions } = aiStudio._test;

test("validates a vendor Studio Plus payment request and exposes the configured transfer details", function () {
  assert.deepEqual(validateAction({ action: "payment_create" }), { action: "payment_create" });
  assert.deepEqual(paymentInstructions(), {
    provider: "OPay",
    accountNumber: "8144438584",
    amountKobo: 950000,
    currency: "NGN",
    term: "one month",
  });
});

test("requires a well-formed JOVAN and transfer reference before payment submission", function () {
  const action = validateAction({
    action: "payment_submit",
    reference: "JVAI-0123456789ABCDEF",
    transferReference: "  OPAY-TRANSFER-9281  ",
  });
  assert.deepEqual(action, {
    action: "payment_submit",
    reference: "JVAI-0123456789ABCDEF",
    transferReference: "OPAY-TRANSFER-9281",
  });

  assert.throws(function () {
    validateAction({ action: "payment_status", reference: "not-a-reference" });
  }, /valid AI Studio payment reference/);
  assert.throws(function () {
    validateAction({
      action: "payment_submit",
      reference: "JVAI-0123456789ABCDEF",
      transferReference: "ab",
    });
  }, /3 to 120 characters/);
  assert.throws(function () {
    validateAction({
      action: "payment_submit",
      reference: "JVAI-0123456789ABCDEF",
      transferReference: "OPAY\nforged",
    });
  }, /3 to 120 characters/);
});

test("validates administrator review actions using the same payment reference format", function () {
  assert.deepEqual(validateAction({ action: "admin_payment_list" }), { action: "admin_payment_list" });
  assert.deepEqual(validateAction({
    action: "admin_payment_confirm",
    reference: "JVAI-0123456789ABCDEF",
  }), {
    action: "admin_payment_confirm",
    reference: "JVAI-0123456789ABCDEF",
  });
  assert.throws(function () {
    validateAction({ action: "admin_payment_reject", reference: "bad" });
  }, /valid AI Studio payment reference/);
});

test("normalizes the returned daily and monthly usage periods", function () {
  assert.equal(usageResponse({ tier: "featured", period: "day", limit: 200 }).period, "day");
  assert.equal(usageResponse({ tier: "free", period: "month", limit: 3 }).period, "month");
  assert.equal(usageResponse({ tier: "free", period: "invalid" }).period, "month");
});
