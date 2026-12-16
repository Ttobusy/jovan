"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

function read(file) {
  return fs.readFileSync(path.join(__dirname, "..", file), "utf8");
}

test("vendor customer payment details and dashboard PIN are collected securely", function () {
  const dashboard = read("JOVAN/vendor/jovan-integration.js");
  const authPage = read("auth.html");
  const supportPage = read("support.html");

  assert.match(dashboard, /label: "Payment Methods"/);
  assert.match(dashboard, /if \(route === "payments"\) return paymentMethodsPage\(\)/);
  assert.match(dashboard, /Customer payment method[\s\S]*vendor-checkout-method-form/);
  assert.match(dashboard, /vendor-external-orders/);
  assert.match(dashboard, /data-external-payment-action="confirm_payment"/);
  assert.match(dashboard, /data-tour-action="visit"/);
  assert.match(dashboard, /vendor-dashboard-pin-form/);
  assert.match(dashboard, /set_dashboard_pin/);
  assert.match(dashboard, /verify_dashboard_pin/);
  assert.match(dashboard, /resetPasswordForEmail\(secureSession\.user\.email/);
  assert.match(dashboard, /flow=dashboard-pin/);
  assert.match(dashboard, /data-action="reset-dashboard-pin"/);
  assert.match(read("password-reset.html"), /id="reset-pin-form"/);
  assert.match(read("js/password-reset.js"), /action: "set_dashboard_pin"/);
  assert.match(dashboard, /JOVAN_VENDOR_RENDER_GATE/);
  assert.match(read("api/account/delete.js"), /updateUserById\(user\.id/);
  assert.match(read("api/account/delete.js"), /jovan_dashboard_pin_hash/);
  assert.doesNotMatch(read("SUPABASE_PAYMENTS.sql"), /jovan_vendor_dashboard_pins/);
  assert.match(dashboard, /function chartMarkup\(metrics\)/);
  assert.match(dashboard, /metrics\.sales_by_day/);
  assert.match(dashboard, /statsMarkup\(metrics\)/);
  assert.match(dashboard, /data-route="commerce"/);
  assert.match(dashboard, /data-route="products"/);
  assert.doesNotMatch(dashboard, /Online payments are not enabled/);
  assert.match(read("JOVAN/vendor/index.html"), /jovan-integration\.js\?v=dashboard-pin-reset-20261216/);
  assert.doesNotMatch(authPage, /name="(?:bank_code|account_number)"/);
  assert.match(supportPage, /Do I add payment details while signing up\?[\s\S]*?No\./);
});

test("new vendor signup directs to an interactive dashboard tutorial", function () {
  const auth = read("js/auth.js");
  const authPage = read("auth.html");
  const dashboard = read("JOVAN/vendor/jovan-integration.js");
  const app = read("JOVAN/vendor/app.js");

  assert.match(auth, /dashboard\.html\?tutorial=vendor/);
  assert.match(authPage, /id="signup-fields"/);
  assert.match(dashboard, /YOUR DASHBOARD TOUR/);
  assert.match(dashboard, /Finish tour/);
  assert.match(dashboard, /Payment Methods/);
  assert.match(app, /JOVAN_VENDOR_START_TOUR\(\)/);
});

test("mobile dashboard navigation uses the sliding sidebar instead of its three topbar actions", function () {
  const dashboard = read("JOVAN/vendor/jovan-integration.js");
  const css = read("JOVAN/vendor/styles.css");
  const app = read("JOVAN/vendor/app.js");

  assert.match(dashboard, /aria-controls="dashboard-sidebar" aria-expanded="false"/);
  assert.match(css, /\.sidebar\s*\{[\s\S]*?transform: translateX\(-105%\)/);
  assert.match(css, /body\.sidebar-open \.sidebar\s*\{[\s\S]*?transform: translateX\(0\)/);
  assert.match(css, /\.topbar-actions\s*\{\s*display:\s*none\s*;\s*\}/);
  assert.match(app, /aria-expanded/, "menu state is exposed to assistive technology");
});

test("account deletion shows its permanent-success message only after API confirmation", function () {
  const integration = read("JOVAN/vendor/jovan-integration.js");
  const successPosition = integration.indexOf('window.location.replace("../../index.html?account_deleted=1")');
  const responsePosition = integration.indexOf('readResponse(response, "Account deletion")');

  assert.ok(responsePosition >= 0);
  assert.ok(successPosition > responsePosition);
  assert.match(integration, /Your account has NOT been deleted/);
  assert.match(integration, /result\.account_deleted !== true/);
  assert.match(integration, /window\.location\.replace\("\.\.\/\.\.\/index\.html\?account_deleted=1"\)/);
});

test("store deletion is available from the active vendor storefronts page", function () {
  const integration = read("JOVAN/vendor/jovan-integration.js");
  const accountApi = read("api/account/delete.js");

  assert.match(integration, /data-vendor-action="delete-store"/);
  assert.match(integration, /action: "delete_store"/);
  assert.match(integration, /deleteVendorStore\(id\)/);
  assert.match(accountApi, /retireVendorStore\(admin, user\.id, input\.store_id\)/);
  assert.match(accountApi, /jovan_public_stores[\s\S]*?deleted_at/);
  assert.match(integration, /Contact Support and ask the site administrator to finish server setup/);
});

test("JOVAN pages expose a persistent Contact Support shortcut", function () {
  const app = read("js/app.js");
  const siteStyles = read("css/theme.css");
  const vendorStyles = read("JOVAN/vendor/jovan-integration.css");

  assert.match(app, /className = "jovan-support-shortcut"/);
  assert.match(app, /link\.href = "\/support\.html"/);
  assert.match(siteStyles, /\.jovan-support-shortcut\s*\{/);
  assert.match(vendorStyles, /\.jovan-support-shortcut\s*\{/);
});
