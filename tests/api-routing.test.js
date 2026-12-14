"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const dispatchApiRoute = require("../lib/api/dispatch");

function createResponse() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test("dispatches by request path without letting query parameters select a handler", function () {
  const req = { url: "/api/payments/orders?action=verify&view=customer" };
  const res = createResponse();
  let receivedRequest;

  const result = dispatchApiRoute(req, res, "/api/payments/", {
    orders(request) {
      receivedRequest = request;
      return "orders handler";
    },
    verify() {
      return "verify handler";
    },
  });

  assert.equal(result, "orders handler");
  assert.equal(receivedRequest, req);
  assert.equal(res.statusCode, null);
});

test("returns 404 for unknown or nested API routes", function () {
  const res = createResponse();

  dispatchApiRoute({ url: "/api/trust/admin/extra" }, res, "/api/trust/", {
    admin() {},
  });

  assert.equal(res.statusCode, 404);
  assert.deepEqual(res.body, { error: "API route not found." });
});
