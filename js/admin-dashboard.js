(function () {
  "use strict";
  const root = document.getElementById("admin-content");
  let selectedRange = "30d";
  let selectedDates = null;
  function escape(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }
  function cash(value) {
    return value == null ? "Unavailable" : window.JovanMoney.formatKobo(Number(value));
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
  function kpi(label, value, note) {
    return '<article><span>' + escape(label) + '</span><strong>' + escape(value) + '</strong><small>' + escape(note) + '</small></article>';
  }
  async function render() {
    root.innerHTML = '<p class="analytics-loading" role="status">Loading platform records…</p>';
    try {
      const query = new URLSearchParams({ range: selectedRange });
      if (selectedRange === "custom" && selectedDates) {
        query.set("from", selectedDates.from);
        query.set("to", selectedDates.to);
      }
      const data = await api("/api/analytics/admin?" + query.toString());
      const trust = await api("/api/trust/admin");
      const m = data.metrics;
      root.innerHTML =       '<div class="analytics-heading"><div><span class="eyebrow">REAL PLATFORM PERFORMANCE</span><h2>Revenue &amp; operations</h2><p>Period uses Africa/Lagos dates. Metrics with missing source data are explicitly unavailable.</p></div><label>Reporting period<select id="admin-period"><option value="today">Today</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="this_month">This month</option><option value="custom">Custom dates</option></select></label></div><form id="admin-custom-range" class="analytics-custom-range"' + (selectedRange === "custom" ? "" : " hidden") + '><label>From<input type="date" name="from" required value="' + escape(data.range.from_date) + '"></label><label>To<input type="date" name="to" required value="' + escape(data.range.to_date) + '"></label><button class="button button-outline" type="submit">Apply dates</button></form>' +
        '<div class="analytics-kpis">' +
        kpi("GMV", cash(m.gmv_kobo), m.order_count + " verified orders") +
        kpi("Commission revenue", cash(m.commission_revenue_kobo), "After recorded refunds") +
        kpi("Platform profit", cash(m.platform_profit_kobo), m.platform_profit_complete ? "AI costs and recorded platform costs included" : "Incomplete — configure AI exchange rate") +
        kpi("Active vendors", m.active_vendors, m.vendor_signups + " signups in selected period") +
        '</div><div class="analytics-grid"><section class="analytics-card"><h3>Revenue definitions &amp; availability</h3><dl class="analytics-stats"><div><dt>Subscriptions</dt><dd>' + escape(cash(m.subscription_revenue_kobo)) + '</dd></div><div><dt>Recurring MRR / ARR</dt><dd>Unavailable — recurring billing is not implemented</dd></div><div><dt>Platform costs</dt><dd>' + escape(cash(m.platform_costs_kobo)) + '</dd></div><div><dt>Payment gateway fees</dt><dd>' + escape(cash(m.gateway_fees_passed_through_kobo)) + ' (vendor-paid)</dd></div><div><dt>AI events missing NGN cost</dt><dd>' + escape(m.ai_costs_missing_exchange_rate) + '</dd></div><div><dt>Vendor activation</dt><dd>' + escape(m.activation_rate_bps == null ? "Unavailable" : (m.activation_rate_bps / 100).toFixed(1) + "%") + '</dd></div><div><dt>Churn / LTV:CAC</dt><dd>Unavailable — no subscription or acquisition cohort data</dd></div></dl></section>' +
        '<section class="analytics-card"><h3>Ledger reconciliation</h3><p class="' + (data.reconciliation.matches ? "trust-status" : "analytics-error") + '">' + (data.reconciliation.matches ? "Ledger totals match verified payment records." : "Mismatch detected. Review the differences below.") + '</p><div class="analytics-table-wrap"><table><thead><tr><th>Entry type</th><th>Expected</th><th>Ledger</th><th>Difference</th></tr></thead><tbody>' + data.reconciliation.checks.map(function (item) { return '<tr><td>' + escape(item.item) + '</td><td>' + escape(cash(item.expected_kobo)) + '</td><td>' + escape(cash(item.ledger_kobo)) + '</td><td>' + escape(cash(item.difference_kobo)) + '</td></tr>'; }).join("") + '</tbody></table></div></section>' +
        '<section class="analytics-card"><h3>Platform costs</h3><form id="platform-cost-form" class="analytics-expense-form"><label>Amount (₦)<input name="amount" required inputmode="decimal" placeholder="e.g. 15000"></label><label>Category<select name="category"><option value="hosting">Hosting</option><option value="marketing">Marketing</option><option value="support">Support</option><option value="operations">Operations</option><option value="other">Other</option></select></label><label>Date<input name="date" type="date" required></label><label>Note<input name="note" maxlength="500"></label><button class="button button-primary">Record cost</button></form></section>' +
        '<section class="analytics-card"><h3>Vendor contribution by plan</h3><div class="analytics-table-wrap"><table><thead><tr><th>Plan</th><th>Vendors</th><th>Commission</th><th>AI cost</th><th>Contribution before shared costs</th></tr></thead><tbody>' + (data.plans.length ? data.plans.map(function (item) { return '<tr><td>' + escape(item.plan) + '</td><td>' + escape(item.vendors) + '</td><td>' + escape(cash(item.commission_kobo)) + '</td><td>' + escape(cash(item.ai_cost_kobo)) + '</td><td>' + escape(cash(item.contribution_before_shared_costs_kobo)) + '</td></tr>'; }).join("") : '<tr><td colspan="5">No vendor contribution data for this period.</td></tr>') + '</tbody></table></div></section></div>' +
        '<section class="analytics-card"><h2>Activation &amp; retention cohorts</h2><p>Activation counts come from recorded vendor lifecycle milestones. Repeat retention and cohort activation percentages are unavailable until a complete cohort calculation is deployed.</p><div class="analytics-table-wrap"><table><thead><tr><th>Signup month</th><th>Signups</th><th>Paid activation</th></tr></thead><tbody>' + (data.retention_cohorts.length ? data.retention_cohorts.map(function (item) { return '<tr><td>' + escape(item.signup_month) + '</td><td>' + escape(item.signups) + '</td><td>' + escape(item.paid_activation_rate_bps == null ? "Unavailable" : (item.paid_activation_rate_bps / 100).toFixed(1) + "%") + '</td></tr>'; }).join("") : '<tr><td colspan="3">No vendor signups in the selected period.</td></tr>') + '</tbody></table></div></section>' +
        '<section class="analytics-card"><div class="analytics-card-heading"><div><h2>Verification requests</h2><p>Private documents are signed for this review only and expire after two minutes.</p></div></div>' + (trust.verifications.length ? trust.verifications.map(function (item) {
          return '<article class="admin-review-card"><div><h3>' + escape(item.business_name) + '</h3><p>' + escape(item.phone) + ' · ' + escape(item.address) + '</p><p>Document: ' + escape(item.document_type) + (item.duplicate_phone_flag ? ' · <strong>Possible duplicate phone</strong>' : '') + '</p><a href="' + escape(item.document_url) + '" target="_blank" rel="noopener noreferrer">Open private document ↗</a></div><form class="admin-verification-form" data-id="' + escape(item.id) + '"><label>Review note<input name="note" maxlength="1000"></label><button name="decision" value="approved" class="button button-primary">Approve</button><button name="decision" value="rejected" class="button button-outline">Reject</button></form></article>';
        }).join("") : '<p class="analytics-empty">No pending verification requests.</p>') + '</section>' +
        '<section class="analytics-card"><h2>Vendor badge tiers</h2><p>Verified and Trusted can be assigned only after an approved verification request.</p>' + (trust.badges.length ? trust.badges.map(function (badge) {
          return '<form class="admin-badge-form admin-review-card" data-vendor="' + escape(badge.vendor_id) + '"><div><strong>' + escape(badge.vendor_id) + '</strong><small>Current tier: ' + escape(badge.tier) + '</small></div><label>Public tier<select name="tier"><option value="basic"' + (badge.tier === "basic" ? " selected" : "") + '>Basic</option><option value="verified"' + (badge.tier === "verified" ? " selected" : "") + '>Verified</option><option value="trusted"' + (badge.tier === "trusted" ? " selected" : "") + '>Trusted</option></select></label><button class="button button-outline" type="submit">Save tier</button></form>';
        }).join("") : '<p class="analytics-empty">No vendor badge records are available. Run the trust migration and check vendor accounts.</p>') + '</section>' +
        '<section class="analytics-card"><h2>Abuse reports</h2>' + (trust.reports.length ? trust.reports.map(function (item) {
          const hidden = (trust.moderated || []).some(function (record) { return record.store_id === item.target_store_id && record.product_id === item.target_id; });
          const reviewHidden = (trust.moderated_reviews || []).some(function (record) { return record.id === item.target_id; });
          return '<article class="admin-review-card"><div><strong>' + escape(item.target_type) + ' · ' + escape(item.target_id) + '</strong><p>' + escape(item.reason) + '</p><small>Received ' + escape(new Date(item.created_at).toLocaleString()) + '</small>' + (item.target_type === "product" ? '<p>Store: ' + escape(item.target_store_id || "Not linked") + '</p>' : "") + '</div><div>' + (item.target_type === "product" && item.target_store_id ? '<button class="button button-primary" data-moderate-product data-status="' + (hidden ? "visible" : "hidden") + '" data-store="' + escape(item.target_store_id) + '" data-product="' + escape(item.target_id) + '">' + (hidden ? "Restore listing" : "Hide listing") + '</button>' : "") + (item.target_type === "review" ? '<button class="button button-primary" data-moderate-review data-status="' + (reviewHidden ? "published" : "hidden") + '" data-id="' + escape(item.target_id) + '">' + (reviewHidden ? "Restore review" : "Hide review") + '</button>' : "") + '<button class="button button-primary" data-report-action="resolved" data-id="' + escape(item.id) + '">Resolve</button> <button class="button button-outline" data-report-action="dismissed" data-id="' + escape(item.id) + '">Dismiss</button></div></article>';
        }).join("") : '<p class="analytics-empty">No open abuse reports.</p>') + '</section>';
      const picker = document.getElementById("admin-period");
      picker.value = selectedRange;
      picker.addEventListener("change", function () {
        selectedRange = picker.value;
        if (selectedRange === "custom") {
          root.querySelector("#admin-custom-range").hidden = false;
          return;
        }
        selectedDates = null;
        render();
      });
      root.querySelector("#admin-custom-range").addEventListener("submit", function (event) {
        event.preventDefault();
        const form = event.currentTarget;
        selectedRange = "custom";
        selectedDates = { from: form.elements.from.value, to: form.elements.to.value };
        render();
      });
      root.querySelector("#platform-cost-form").addEventListener("submit", savePlatformCost);
      root.querySelectorAll(".admin-verification-form").forEach(function (form) { form.addEventListener("submit", reviewVerification); });
      root.querySelectorAll(".admin-badge-form").forEach(function (form) { form.addEventListener("submit", updateBadge); });
      root.querySelectorAll("[data-report-action]").forEach(function (button) { button.addEventListener("click", reviewReport); });
      root.querySelectorAll("[data-moderate-product]").forEach(function (button) { button.addEventListener("click", moderateProduct); });
      root.querySelectorAll("[data-moderate-review]").forEach(function (button) { button.addEventListener("click", moderateReview); });
    } catch (error) {
      root.innerHTML = '<div class="analytics-error" role="alert"><h2>Administrator dashboard unavailable</h2><p>' + escape(error.message) + '</p><button class="button button-primary" id="admin-retry" type="button">Retry</button></div>';
      root.querySelector("#admin-retry").addEventListener("click", render);
    }
  }
  async function savePlatformCost(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      await api("/api/analytics/platform-costs", { method: "POST", body: JSON.stringify({
        amount_kobo: window.JovanMoney.toKobo(form.elements.amount.value),
        category: form.elements.category.value,
        incurred_on: form.elements.date.value,
        note: form.elements.note.value,
      }) });
      window.Jovan.toast("Platform cost recorded.");
      render();
    } catch (error) { window.Jovan.toast(error.message, true); button.disabled = false; }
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
