"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const dashboardHtml = fs.readFileSync(path.join(__dirname, "../dashboard.html"), "utf8");
const vendorHtml = fs.readFileSync(path.join(__dirname, "../JOVAN/vendor/index.html"), "utf8");
const redirectScript = fs.readFileSync(path.join(__dirname, "../js/dashboard-redirect.js"), "utf8");
const preloadScript = fs.readFileSync(path.join(__dirname, "../JOVAN/vendor/preload.js"), "utf8");

test("dashboard handoff uses a same-origin script and has no dead manual link", function () {
  assert.match(dashboardHtml, /<script defer src="js\/dashboard-redirect\.js"><\/script>/);
  assert.match(dashboardHtml, /<a href="support\.html">Contact Support<\/a>/);
  assert.doesNotMatch(dashboardHtml, /<a\b[^>]*href="(?:\/JOVAN\/vendor\/index\.html|dashboard\.html)"/i);
  assert.match(vendorHtml, /<script src="preload\.js"><\/script>/);
});

test("dashboard redirect preserves query and hash on the vendor dashboard path", function () {
  const redirects = [];
  const window = {
    location: {
      search: "?tab=orders",
      hash: "#/commerce",
      replace(url) {
        redirects.push(url);
      },
    },
  };

  vm.runInNewContext(redirectScript, { window });

  assert.deepEqual(redirects, ["/JOVAN/vendor/index.html?tab=orders#/commerce"]);
});

test("dashboard redirect opens the customer account dashboard for customer sessions", function () {
  let redirect = null;
  const window = {
    location: {
      search: "?tab=payments",
      hash: "",
      replace(url) { redirect = url; },
    },
  };
  const localStorage = {
    getItem(key) {
      assert.equal(key, "jovan.session");
      return JSON.stringify({ id: "customer-1", role: "customer" });
    },
  };

  vm.runInNewContext(redirectScript, { window, localStorage });

  assert.equal(redirect, "/customer-dashboard.html?tab=payments");
});

test("vendor preload sends signed-out visitors to login instead of leaving a blank dashboard", function () {
  let redirect = null;
  const document = {
    documentElement: {
      classList: { add() {} },
      setAttribute() {},
    },
    querySelector() {
      return { content: "" };
    },
  };
  const window = {
    location: {
      search: "",
      hash: "",
      replace(url) {
        redirect = url;
      },
    },
    matchMedia() {
      return { matches: false };
    },
  };

  vm.runInNewContext(preloadScript, {
    URLSearchParams,
    document,
    localStorage: { getItem() { return null; } },
    window,
  });

  assert.equal(redirect, "../../auth.html?mode=login&role=vendor&next=dashboard.html");
});

test("vendor preload reveals an authenticated dashboard and preserves legacy tabs", function () {
  let redirect = null;
  const classes = [];
  const document = {
    documentElement: {
      classList: { add(value) { classes.push(value); } },
      setAttribute() {},
    },
    querySelector() {
      return { content: "" };
    },
  };
  const window = {
    location: {
      search: "?tab=orders",
      hash: "",
      replace(url) {
        redirect = url;
      },
    },
    matchMedia() {
      return { matches: false };
    },
  };

  vm.runInNewContext(preloadScript, {
    URLSearchParams,
    document,
    localStorage: {
      getItem(key) {
        return key === "jovan.session" ? JSON.stringify({ role: "vendor" }) : null;
      },
    },
    window,
  });

  assert.equal(redirect, null);
  assert.deepEqual(classes, ["vendor-authorized"]);
  assert.equal(window.location.hash, "#/commerce");
});
