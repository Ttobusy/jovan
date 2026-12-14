(function () {
  "use strict";

  const CONSENT_KEY = "jovan.analyticsConsent";
  const VISITOR_KEY = "jovan.analyticsVisitor";
  const CONSENT_VERSION = "2026-12-13";
  const CONSENT_COPY = "Allow anonymous visit and checkout events to help JOVAN and makers understand store performance. No advertising cookies or contact details are used.";

  function consent() {
    try { return localStorage.getItem(CONSENT_KEY) === CONSENT_VERSION; }
    catch (error) { console.warn("Analytics consent is unavailable.", error); return false; }
  }

  function visitorKey() {
    let value = localStorage.getItem(VISITOR_KEY);
    if (!value) {
      const bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
      value = Array.from(bytes).map(function (byte) { return byte.toString(16).padStart(2, "0"); }).join("");
      localStorage.setItem(VISITOR_KEY, value);
    }
    return value;
  }

  function source() {
    const requested = new URLSearchParams(location.search).get("utm_source");
    const normalized = String(requested || "").toLowerCase();
    if (/google|bing|duckduckgo|search/.test(normalized)) return "search";
    if (/instagram|tiktok|facebook|whatsapp|x|twitter/.test(normalized)) return "social";
    if (normalized) return "referral";
    const referrer = String(document.referrer || "").toLowerCase();
    if (!referrer) return "direct";
    try {
      if (new URL(referrer).hostname === location.hostname) return "jovan";
    } catch (error) {
      return "referral";
    }
    if (/google\.|bing\.|duckduckgo\./.test(referrer)) return "search";
    if (/instagram\.|tiktok\.|facebook\.|whatsapp\.|t\.co|twitter\./.test(referrer)) return "social";
    return "referral";
  }

  async function sendEvent(type, detail) {
    if (!consent()) return;
    detail = detail || {};
    const storeId = String(detail.store_id || "");
    if (!storeId) return;
    const client = window.Jovan && await window.Jovan.getSupabaseClient();
    const sessionResult = client && await client.auth.getSession();
    if (sessionResult && sessionResult.error) throw sessionResult.error;
    const session = sessionResult && sessionResult.data.session;
    const localUser = window.Jovan && window.Jovan.currentUser();
    if (!session && localUser && localUser.role === "vendor") return;
    const headers = { "Content-Type": "application/json", "Accept": "application/json" };
    if (session && session.access_token) headers.Authorization = "Bearer " + session.access_token;
    const payload = {
      event_id: crypto.randomUUID(),
      event_type: type,
      store_id: storeId,
      product_id: detail.product_id || null,
      order_id: detail.order_id || null,
      visitor_key: visitorKey(),
      source: source(),
      consent: true,
      consent_version: CONSENT_VERSION,
    };
    const response = await fetch("/api/analytics/events", {
      method: "POST",
      headers: headers,
      body: JSON.stringify(payload),
      keepalive: true,
    });
    if (!response.ok) throw new Error("Anonymous analytics event could not be recorded.");
  }

  function showConsent() {
    if (consent() || !document.body || document.getElementById("jovan-analytics-consent")) return;
    const banner = document.createElement("aside");
    banner.id = "jovan-analytics-consent";
    banner.className = "analytics-consent-banner";
    banner.setAttribute("aria-label", "Optional analytics preference");
    const text = document.createElement("p");
    text.textContent = CONSENT_COPY + " Read the " + "Cookie policy.";
    const link = document.createElement("a");
    link.href = "cookies.html";
    link.textContent = "Cookie policy";
    text.replaceChildren(document.createTextNode(CONSENT_COPY + " Read our "), link, document.createTextNode("."));
    const actions = document.createElement("div");
    actions.className = "analytics-consent-actions";
    [["Accept optional analytics", CONSENT_VERSION], ["Decline", "declined"]].forEach(function (option) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = option[1] === CONSENT_VERSION ? "button button-primary" : "button button-outline";
      button.textContent = option[0];
      button.addEventListener("click", function () {
        try { localStorage.setItem(CONSENT_KEY, option[1]); }
        catch (error) { console.error("Could not save analytics consent.", error); }
        banner.remove();
      });
      actions.appendChild(button);
    });
    banner.append(text, actions);
    document.body.appendChild(banner);
  }

  window.JovanAnalytics = {
    track: function (type, detail) {
      sendEvent(type, detail).catch(function (error) {
        console.warn("JOVAN anonymous analytics event was not recorded.", error.message);
      });
    },
  };
  document.addEventListener("DOMContentLoaded", showConsent);
}());
