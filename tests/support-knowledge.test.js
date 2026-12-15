"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

test("loads the same help-answer matcher used by JOVAN Concierge", async function () {
  const module = await import("../js/support-knowledge.mjs");
  assert.equal(typeof module.matchSupportAnswer, "function");
});

test("matches paraphrased vendor payout questions to the payout setup answer", async function () {
  const { matchSupportAnswer: match } = await import("../js/support-knowledge.mjs");
  const answer = {
    question: "Where do I add or update my vendor payout bank details?",
    category: "Vendor fees & payouts",
    text: "Sign in, open the dashboard menu, and choose Payment Methods. Choose your bank and enter the 10-digit account number.",
  };
  const result = match("Where do I access my payment details and input them?", [answer], "vendor");
  assert.equal(result, answer);
});

test("distinguishes customer checkout payment details from vendor payout details", async function () {
  const { matchSupportAnswer: match } = await import("../js/support-knowledge.mjs");
  const answers = [
    {
      question: "Where do I add or update my vendor payout bank details?",
      category: "Vendor fees & payouts",
      text: "Enter the 10-digit bank account number in the verified payout form.",
    },
    {
      question: "Where do I enter my own payment details as a customer?",
      category: "Orders & payments",
      text: "Enter payment details only on Paystack's hosted checkout page.",
    },
  ];
  assert.equal(match("Where do I enter payment details?", answers, "customer"), answers[1]);
  assert.equal(match("Where do I enter payment details?", answers), answers[1]);
});

test("support guide documents payout access and links answers to account actions", function () {
  const supportPage = fs.readFileSync(path.join(__dirname, "..", "support.html"), "utf8");
  const concierge = fs.readFileSync(path.join(__dirname, "..", "js", "ai.js"), "utf8");
  const vendorDashboard = fs.readFileSync(path.join(__dirname, "..", "JOVAN", "vendor", "jovan-integration.js"), "utf8");

  assert.match(supportPage, /<details data-faq-item id="vendor-payout-account">[\s\S]*?<summary>Where do I add or update my vendor payout bank details\?<\/summary>/);
  assert.match(supportPage, /How do I let customers pay me using my own account\?[\s\S]*?Customer payment method/);
  assert.match(supportPage, /Why does my vendor account show as Basic vendor\?/);
  assert.match(supportPage, /How do I protect my vendor dashboard\?/);
  assert.match(vendorDashboard, /Payment Methods[\s\S]*Customer payment method[\s\S]*vendor-checkout-method-form/);
  assert.match(vendorDashboard, /vendor-checkout-method-form/);
  assert.match(supportPage, /Do I add payment details while signing up\?/);
  assert.match(supportPage, /customer-dashboard\.html/);
  assert.match(concierge, /fetch\(new URL\("\/support\.html", location\.origin\)\.href/);
  assert.match(concierge, /matchSupportAnswer\(text, results\[0\], user && user\.role\)/);
  assert.match(concierge, /encodeURIComponent\(answer\.id\)/);
  assert.match(concierge, /Read support answer:/);
});
