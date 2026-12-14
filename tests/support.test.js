"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

class Element {
  constructor(text, dataset) {
    this.textContent = text || "";
    this.value = "";
    this.dataset = dataset || {};
    this.hidden = false;
    this.attributes = {};
    this.listeners = {};
    this.classes = new Set();
    this.classList = {
      toggle: (name, enabled) => enabled ? this.classes.add(name) : this.classes.delete(name),
    };
  }

  addEventListener(name, callback) {
    this.listeners[name] = callback;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  dispatch(name) {
    if (this.listeners[name]) this.listeners[name]({ target: this });
  }
}

function supportPage() {
  const search = new Element();
  const status = new Element();
  const noResults = new Element();
  const accountItem = new Element("Where do I go after vendor sign-up? Open dashboard.");
  const storeItem = new Element("How do I publish my storefront?");
  const categories = [
    new Element("", { faqCategory: "account" }),
    new Element("", { faqCategory: "store" }),
  ];
  categories[0].querySelectorAll = () => [accountItem];
  categories[1].querySelectorAll = () => [storeItem];
  const filters = [
    new Element("", { faqFilter: "all" }),
    new Element("", { faqFilter: "account" }),
  ];
  let ready;
  const document = {
    addEventListener: (name, callback) => { if (name === "DOMContentLoaded") ready = callback; },
    getElementById: (id) => ({
      "support-search": search,
      "support-result-status": status,
      "support-no-results": noResults,
      "support-ask-jovan": null,
    })[id] || null,
    querySelectorAll: (selector) => ({
      "[data-faq-category]": categories,
      "[data-faq-item]": [accountItem, storeItem],
      "[data-faq-filter]": filters,
    })[selector] || [],
    querySelector: () => null,
  };
  const source = fs.readFileSync(path.join(__dirname, "..", "js", "support.js"), "utf8");
  vm.runInNewContext(source, { document, window: { setTimeout: setTimeout } });
  ready();
  return { accountItem, categories, filters, noResults, search, status, storeItem };
}

test("support answers filter by category and search, with a no-results state", function () {
  const page = supportPage();
  assert.equal(page.status.textContent, "2 answers shown.");
  assert.equal(page.accountItem.id, "support-answer-1");
  assert.equal(page.storeItem.id, "support-answer-2");

  page.filters[1].dispatch("click");
  assert.equal(page.accountItem.hidden, false);
  assert.equal(page.storeItem.hidden, true);
  assert.equal(page.status.textContent, "1 answer shown.");
  assert.equal(page.filters[1].attributes["aria-pressed"], "true");

  page.filters[0].dispatch("click");
  page.search.value = "publish";
  page.search.dispatch("input");
  assert.equal(page.accountItem.hidden, true);
  assert.equal(page.storeItem.hidden, false);
  assert.equal(page.status.textContent, "1 answer shown.");

  page.search.value = "no matching answer";
  page.search.dispatch("input");
  assert.equal(page.storeItem.hidden, true);
  assert.equal(page.noResults.hidden, false);
  assert.equal(page.status.textContent, "0 answers shown.");
});
