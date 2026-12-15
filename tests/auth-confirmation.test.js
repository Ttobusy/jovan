"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

function read(relativePath) {
  return fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
}

test("email confirmation links create a session and redirect customers or vendors automatically", function () {
  const auth = read("js/auth.js");
  const authPage = read("auth.html");
  const setup = read("SUPABASE_SETUP.md");

  assert.match(auth, /confirmationUrl\.searchParams\.set\("role", role\)/);
  assert.match(auth, /role === "vendor" \? "dashboard\.html\?tutorial=vendor" : "customer-dashboard\.html"/);
  assert.match(auth, /const hasEmailConfirmationCallback = params\.has\("code"\)/);
  assert.match(auth, /exchangeCodeForSession\(params\.get\("code"\)\)/);
  assert.match(auth, /persistSupabaseAccount\(session\.user, true, role\)/);
  assert.match(auth, /location\.replace\(returnPath\(\) \|\| \(role === "vendor" \? "dashboard\.html" : "customer-dashboard\.html"\)\)/);
  assert.match(authPage, /js\/auth\.js\?v=20261215063000/);
  assert.match(setup, /role=customer&next=customer-dashboard\.html/);
  assert.match(setup, /sign customers and vendors in automatically/i);
});
