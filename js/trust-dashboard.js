(function () {
  "use strict";
  function escape(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }
  async function session() {
    const client = await window.Jovan.getSupabaseClient();
    if (!client) throw new Error("The account service is unavailable.");
    const result = await client.auth.getSession();
    if (result.error) throw result.error;
    if (!result.data.session) throw new Error("Sign in to your vendor account first.");
    return { client: client, token: result.data.session.access_token };
  }
  async function request(url, options) {
    const auth = await session();
    const response = await fetch(url, Object.assign({
      headers: { Authorization: "Bearer " + auth.token, "Content-Type": "application/json" },
      cache: "no-store",
    }, options || {}));
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Trust request failed.");
    return { data: data, auth: auth };
  }
  async function loadVendor(root) {
    root.innerHTML = '<div class="analytics-loading" role="status">Loading vendor trust status…</div>';
    try {
      const result = await request("/api/trust/verification");
      const status = result.data.request;
      const store = window.Jovan.getStores().find(function (item) { return item.ownerId === (window.Jovan.currentUser().authId || window.Jovan.currentUser().id); });
      let reviews = [];
      if (store) reviews = (await request("/api/trust/reviews?store_id=" + encodeURIComponent(store.id))).data.reviews;
      root.innerHTML = '<div class="analytics-heading"><div><span class="eyebrow">TRUST BUILDS GOOD BUSINESS</span><h2>Verification &amp; reviews</h2><p>Verified reviews require a delivered Paystack order. Keep verification details private and share only with JOVAN’s review team.</p></div><span class="trust-tier trust-tier-' + escape(result.data.tier) + '">' + escape(result.data.tier) + ' vendor</span></div>' +
        '<section class="analytics-card"><h3>Business verification</h3>' +
        (status && status.status === "approved" ? '<p class="trust-status">Verified on ' + escape(new Date(status.reviewed_at).toLocaleDateString()) + '. Your public badge is active.</p>' : status && status.status === "pending" ? '<p class="trust-status">Your request is awaiting review. We will update its status here.</p>' : status && status.status === "rejected" ? '<p class="trust-status">This request needs attention: ' + escape(status.reviewer_note || "Please resubmit accurate details.") + '</p>' : '<p>Submit your business details and one supporting identity or CAC/business document for manual review.</p>') +
        (status && ["pending", "approved"].includes(status.status) ? "" : '<form id="trust-verification-form" class="analytics-expense-form"><label>Business name<input name="business" required minlength="2" maxlength="100"></label><label>Phone<input name="phone" type="tel" required maxlength="20" placeholder="+234…"></label><label>Business address<input name="address" required minlength="5" maxlength="300"></label><label>Document type<select name="document_type"><option value="identity">Identity document</option><option value="business">CAC / business document</option></select></label><label>Document (PDF/JPG/PNG/WebP, max 5 MB)<input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" required></label><button class="button button-primary" type="submit">Submit for review</button></form>') +
        '<p class="analytics-note">Documents are kept in private storage and are not displayed on your storefront. Review may require manual follow-up. JOVAN is not a government identity-verification provider.</p></section>' +
        '<section class="analytics-card"><h3>Verified-purchase reviews</h3><p>Only buyers with a delivered online order can publish a review.</p>' +
        (reviews.length ? reviews.map(function (review) {
          return '<article class="trust-review"><div><strong>' + escape("★".repeat(review.rating)) + '</strong><time>' + escape(new Date(review.created_at).toLocaleDateString()) + '</time></div><p>' + escape(review.body || "No written comment.") + '</p>' +
            (review.vendor_reply ? '<blockquote>Your reply: ' + escape(review.vendor_reply) + '</blockquote>' : '<form class="trust-reply-form" data-review="' + escape(review.id) + '"><label>Reply to your customer<input name="reply" required maxlength="1000"></label><button class="button button-outline" type="submit">Reply</button></form>') +
            '<button type="button" class="trust-report-button" data-report="' + escape(review.id) + '">Report this review</button></article>';
        }).join("") : '<p class="analytics-empty">There are no verified reviews yet. After delivery, customers can share feedback.</p>') + '</section>';
      const form = root.querySelector("#trust-verification-form");
      if (form) form.addEventListener("submit", function (event) { submitVerification(event, root); });
      root.querySelectorAll(".trust-reply-form").forEach(function (formNode) {
        formNode.addEventListener("submit", function (event) { submitReply(event, root); });
      });
      root.querySelectorAll("[data-report]").forEach(function (button) {
        button.addEventListener("click", function () { submitReport(button.dataset.report, root); });
      });
    } catch (error) {
      root.innerHTML = '<div class="analytics-error" role="alert"><h2>Trust tools unavailable</h2><p>' + escape(error.message) + '</p><button class="button button-primary" id="trust-retry" type="button">Retry</button></div>';
      root.querySelector("#trust-retry").addEventListener("click", function () { loadVendor(root); });
    }
  }
  async function submitVerification(event, root) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button");
    const file = form.elements.file.files[0];
    if (!file || file.size > 5242880 || !/^(application\/pdf|image\/(jpeg|png|webp))$/i.test(file.type)) {
      window.Jovan.toast("Choose a PDF, JPG, PNG, or WebP under 5 MB.", true);
      return;
    }
    button.disabled = true;
    try {
      const extension = file.name.split(".").pop().toLowerCase();
      const upload = await request("/api/trust/verification", {
        method: "POST", body: JSON.stringify({ action: "upload_url", extension: extension }),
      });
      const savedFile = await upload.auth.client.storage.from(upload.data.bucket)
        .uploadToSignedUrl(upload.data.path, upload.data.token, file, { contentType: file.type });
      if (savedFile.error) throw savedFile.error;
      await request("/api/trust/verification", { method: "POST", body: JSON.stringify({
        business_name: form.elements.business.value,
        phone: form.elements.phone.value,
        address: form.elements.address.value,
        document_type: form.elements.document_type.value,
        document_path: upload.data.path,
      }) });
      window.Jovan.toast("Verification request submitted securely.");
      loadVendor(root);
    } catch (error) {
      window.Jovan.toast(error.message, true);
      button.disabled = false;
    }
  }
  async function submitReply(event, root) {
    event.preventDefault();
    const form = event.currentTarget;
    try {
      await request("/api/trust/reviews", { method: "POST", body: JSON.stringify({
        action: "reply", review_id: form.dataset.review, reply: form.elements.reply.value,
      }) });
      window.Jovan.toast("Your reply was published.");
      loadVendor(root);
    } catch (error) { window.Jovan.toast(error.message, true); }
  }
  async function submitReport(reviewId, root) {
    const reason = window.prompt("Why should JOVAN review this content? Include at least 10 characters.");
    if (reason == null) return;
    try {
      await request("/api/trust/reviews", { method: "POST", body: JSON.stringify({
        action: "report", target_type: "review", target_id: reviewId, reason: reason,
      }) });
      window.Jovan.toast("Report submitted for review.");
    } catch (error) { window.Jovan.toast(error.message, true); }
  }
  document.addEventListener("jovan:dashboard-panel", function (event) {
    if (event.detail.view === "trust") loadVendor(event.detail.root);
  });
}());
