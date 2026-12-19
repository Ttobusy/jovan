"use strict";

(function (root) {
  async function readResponse(response, service) {
    const body = await response.text();
    let data;
    try {
      data = body ? JSON.parse(body) : {};
    } catch (_) {
      if (response.status === 404) {
        throw new Error(service + " API endpoint was not found (HTTP 404). Deploy the latest JOVAN API functions, then retry.");
      }
      throw new Error(service + " returned an unreadable response (HTTP " + response.status + "). Try again shortly.");
    }
    if (!response.ok) {
      throw new Error(data.error || service + " request failed (HTTP " + response.status + ").");
    }
    return data;
  }

  if (typeof module !== "undefined" && module.exports) module.exports = readResponse;
  if (root) {
    root.JovanApi = root.JovanApi || {};
    root.JovanApi.readResponse = readResponse;
  }
}(typeof window !== "undefined" ? window : globalThis));
