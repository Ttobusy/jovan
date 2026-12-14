"use strict";

module.exports = function dispatchApiRoute(req, res, prefix, handlers) {
  const requestUrl = typeof req.url === "string" ? req.url : "";
  const pathname = new URL(requestUrl, "http://localhost").pathname;
  const route = pathname.startsWith(prefix) ? pathname.slice(prefix.length).replace(/\/+$/, "") : "";
  const handler = Object.prototype.hasOwnProperty.call(handlers, route) ? handlers[route] : null;

  if (typeof handler !== "function") return res.status(404).json({ error: "API route not found." });
  return handler(req, res);
};
