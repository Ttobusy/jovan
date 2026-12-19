(function () {
  "use strict";
  const root = document.getElementById("admin-content");

  function escape(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  async function getToken() {
    const client = await window.Jovan.getSupabaseClient();
    if (!client) throw new Error("Supabase is not configured.");
    const result = await client.auth.getSession();
    if (result.error) throw result.error;
    if (!result.data.session) throw new Error("Sign in with the JOVAN administrator account.");
    return result.data.session.access_token;
  }

  async function api(url, options) {
    const token = await getToken();
    const response = await fetch(url, Object.assign({
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      cache: "no-store",
    }, options || {}));
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Administrator request failed.");
    return data;
  }

  async function render() {
    root.innerHTML = '<p class="trust-loading" role="status">Loading trust and moderation records…</p>';
    try {
      const trust = await api("/api/trust/admin");
      root.innerHTML = '<div class="admin-trust-content">' +
        '<section class="admin-trust-card"><div class="admin-trust-heading"><div><h2>Verification requests</h2><p>Private documents are signed for this review only and expire after two minutes.</p></div></div>' +
        (trust.verifications.length ? trust.verifications.map(function (item) {
          return '<article class="admin-review-card"><div><h3>' + escape(item.business_name) + '</h3><p>' + escape(item.phone) + ' · ' + escape(item.address) + '</p><p>Document: ' + escape(item.document_type) + (item.duplicate_phone_flag ? ' · <strong>Possible duplicate phone</strong>' : '') + '</p><a href="' + escape(item.document_url) + '" target="_blank" rel="noopener noreferrer">Open private document ↗</a></div><form class="admin-verification-form" data-id="' + escape(item.id) + '"><label>Review note<input name="note" maxlength="1000"></label><button name="decision" value="approved" class="button button-primary">Approve</button><button name="decision" value="rejected" class="button button-outline">Reject</button></form></article>';
        }).join("") : '<p class="trust-empty">No pending verification requests.</p>') + '</section>' +
        '<section class="admin-trust-card"><h2>Vendor badge tiers</h2><p>Verified and Trusted can be assigned only after an approved verification request.</p>' +
        (trust.badges.length ? trust.badges.map(function (badge) {
          return '<form class="admin-badge-form admin-review-card" data-vendor="' + escape(badge.vendor_id) + '"><div><strong>' + escape(badge.vendor_id) + '</strong><small>Current tier: ' + escape(badge.tier) + '</small></div><label>Public tier<select name="tier"><option value="basic"' + (badge.tier === "basic" ? " selected" : "") + '>Basic</option><option value="verified"' + (badge.tier === "verified" ? " selected" : "") + '>Verified</option><option value="trusted"' + (badge.tier === "trusted" ? " selected" : "") + '>Trusted</option></select></label><button class="button button-outline" type="submit">Save tier</button></form>';
        }).join("") : '<p class="trust-empty">No vendor badge records are available. Run the trust migration and check vendor accounts.</p>') + '</section>' +
        '<section class="admin-trust-card"><h2>Abuse reports</h2>' +
        (trust.reports.length ? trust.reports.map(function (item) {
          const hidden = (trust.moderated || []).some(function (record) { return record.store_id === item.target_store_id && record.product_id === item.target_id; });
          const reviewHidden = (trust.moderated_reviews || []).some(function (record) { return record.id === item.target_id; });
          return '<article class="admin-review-card"><div><strong>' + escape(item.target_type) + ' · ' + escape(item.target_id) + '</strong><p>' + escape(item.reason) + '</p><small>Received ' + escape(new Date(item.created_at).toLocaleString()) + '</small>' + (item.target_type === "product" ? '<p>Store: ' + escape(item.target_store_id || "Not linked") + '</p>' : "") + '</div><div>' + (item.target_type === "product" && item.target_store_id ? '<button class="button button-primary" data-moderate-product data-status="' + (hidden ? "visible" : "hidden") + '" data-store="' + escape(item.target_store_id) + '" data-product="' + escape(item.target_id) + '">' + (hidden ? "Restore listing" : "Hide listing") + '</button>' : "") + (item.target_type === "review" ? '<button class="button button-primary" data-moderate-review data-status="' + (reviewHidden ? "published" : "hidden") + '" data-id="' + escape(item.target_id) + '">' + (reviewHidden ? "Restore review" : "Hide review") + '</button>' : "") + '<button class="button button-primary" data-report-action="resolved" data-id="' + escape(item.id) + '">Resolve</button> <button class="button button-outline" data-report-action="dismissed" data-id="' + escape(item.id) + '">Dismiss</button></div></article>';
        }).join("") : '<p class="trust-empty">No open abuse reports.</p>') + '</section></div>';

      root.querySelectorAll(".admin-verification-form").forEach(function (form) { form.addEventListener("submit", reviewVerification); });
      root.querySelectorAll(".admin-badge-form").forEach(function (form) { form.addEventListener("submit", updateBadge); });
      root.querySelectorAll("[data-report-action]").forEach(function (button) { button.addEventListener("click", reviewReport); });
      root.querySelectorAll("[data-moderate-product]").forEach(function (button) { button.addEventListener("click", moderateProduct); });
      root.querySelectorAll("[data-moderate-review]").forEach(function (button) { button.addEventListener("click", moderateReview); });
    } catch (error) {
      root.innerHTML = '<div class="trust-error" role="alert"><h2>Trust tools unavailable</h2><p>' + escape(error.message) + '</p><button class="button button-primary" id="admin-retry" type="button">Retry</button></div>';
      root.querySelector("#admin-retry").addEventListener("click", render);
    }
  }

  async function reviewVerification(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const decision = event.submitter && event.submitter.value;
    if (!decision) return;
    try {
      await api("/api/trust/admin", { method: "POST", body: JSON.stringify({
        action: "verification", request_id: form.dataset.id,
        status: decision, note: form.elements.note.value,
      }) });
      window.Jovan.toast("Verification decision saved.");
      render();
    } catch (error) { window.Jovan.toast(error.message, true); }
  }

  async function updateBadge(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      await api("/api/trust/admin", { method: "POST", body: JSON.stringify({
        action: "badge", vendor_id: form.dataset.vendor, tier: form.elements.tier.value,
      }) });
      window.Jovan.toast("Public vendor badge updated.");
      render();
    } catch (error) { window.Jovan.toast(error.message, true); button.disabled = false; }
  }

  async function reviewReport(event) {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await api("/api/trust/admin", { method: "POST", body: JSON.stringify({
        action: "report", report_id: button.dataset.id, status: button.dataset.reportAction,
      }) });
      window.Jovan.toast("Report status updated.");
      render();
    } catch (error) { window.Jovan.toast(error.message, true); button.disabled = false; }
  }

  async function moderateProduct(event) {
    const button = event.currentTarget;
    const note = window.prompt("Add an internal moderation note (optional).") || "";
    button.disabled = true;
    try {
      await api("/api/trust/admin", { method: "POST", body: JSON.stringify({
        action: "moderate_product", store_id: button.dataset.store,
        product_id: button.dataset.product, status: button.dataset.status, note: note,
      }) });
      window.Jovan.toast(button.dataset.status === "hidden" ? "Listing hidden from public storefronts." : "Listing restored to public storefronts.");
      render();
    } catch (error) { window.Jovan.toast(error.message, true); button.disabled = false; }
  }

  async function moderateReview(event) {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await api("/api/trust/admin", { method: "POST", body: JSON.stringify({
        action: "moderate_review", review_id: button.dataset.id, status: button.dataset.status,
      }) });
      window.Jovan.toast(button.dataset.status === "hidden" ? "Review hidden from public storefronts." : "Review restored.");
      render();
    } catch (error) { window.Jovan.toast(error.message, true); button.disabled = false; }
  }

  document.getElementById("admin-refresh").addEventListener("click", render);
  render();
}());
