"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const rates = require("../js/commission-rates");

test("publishes the full category schedule with unique IDs and Jumia benchmark bounds", function () {
  const ids = rates.categories.map(function (category) { return category.id; });
  const minimum = Math.min.apply(Math, rates.categories.map(function (category) { return category.basisPoints; }));
  const maximum = Math.max.apply(Math, rates.categories.map(function (category) { return category.basisPoints; }));

  assert.equal(rates.categories.length, 29);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(minimum, 700);
  assert.equal(maximum, 2200);
  assert.equal(rates.resolve("mobile_phones").basisPoints, 700);
  assert.equal(rates.resolve("Grocery").basisPoints, 2200);
  assert.equal(rates.resolve("unknown category"), null);
  assert.equal(rates.fallback.id, "others");
  assert.equal(rates.calculateCommissionKobo(1000000, "others"), 160000);
  assert.equal(rates.calculateCommissionKobo(1000000, "mobile_phones"), 70000);
  assert.equal(rates.calculateCommissionKobo(1000000, "grocery"), 220000);
  assert.equal(rates.calculateCommissionKobo(1000000, "unknown category"), null);
  assert.equal(rates.calculateCommissionKobo(-1, "others"), null);
});
