"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const readResponse = require("../lib/api-response");

function response(status, body) {
  return {
    status: status,
    ok: status >= 200 && status < 300,
    text: async function () { return body; },
  };
}

test("API response helper parses successful JSON responses", async function () {
  assert.deepEqual(await readResponse(response(200, '{"orders":[]}'), "Orders"), { orders: [] });
});

test("API response helper explains plain-text missing routes without leaking a parser error", async function () {
  await assert.rejects(
    readResponse(response(404, "Not found"), "Analytics"),
    /Analytics API endpoint was not found \(HTTP 404\)/
  );
});

test("API response helper preserves JSON API errors", async function () {
  await assert.rejects(
    readResponse(response(503, '{"error":"Online payments are disabled."}'), "Payments"),
    /Online payments are disabled/
  );
});
