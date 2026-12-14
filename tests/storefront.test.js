"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const storePage = require("../api/store-page");
const { escapeHtml, imageUrl, publicProductMarkup, colorValue, contactUrl } = storePage._test;

test("escapes untrusted storefront and product text", function () {
  assert.equal(escapeHtml("<script>&\"'"), "&lt;script&gt;&amp;&quot;&#39;");
  const markup = publicProductMarkup({
    name: "<img src=x onerror=alert(1)>",
    description: "<script>bad()</script>",
    price: "1000",
  }, "/store.html?store=example#store-products");
  assert.doesNotMatch(markup, /<script>|<img src=x/);
  assert.match(markup, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test("only accepts HTTPS storefront imagery and contact links", function () {
  assert.equal(imageUrl("javascript:alert(1)"), "");
  assert.equal(imageUrl("http://example.com/image.jpg"), "");
  assert.equal(contactUrl("javascript:alert(1)"), "");
  assert.equal(contactUrl("https://example.com/contact"), "https://example.com/contact");
});

test("accepts only six-digit hex store colors for generated storefront styles", function () {
  assert.equal(colorValue("#a64f30", "#000000"), "#a64f30");
  assert.equal(colorValue("red; background:url(javascript:1)", "#000000"), "#000000");
});
