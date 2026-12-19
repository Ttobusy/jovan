(function () {
  "use strict";

  function escape(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  async function load(root) {
    root.innerHTML = '<div class="security-loading" role="status">Checking account protection…</div>';
    try {
      const client = await window.Jovan.getSupabaseClient();
      if (!client) throw new Error("The account service is unavailable.");
      const factorsResult = await client.auth.mfa.listFactors();
      if (factorsResult.error) throw factorsResult.error;
      const factors = factorsResult.data.totp || [];
      const verified = factors.find(function (factor) { return factor.status === "verified"; });
      const pending = factors.find(function (factor) { return factor.status !== "verified"; });
      root.innerHTML = '<div class="panel-title-row"><div><span class="eyebrow">ACCOUNT PROTECTION</span><h2>Vendor sign-in security</h2><p>Use an authenticator app as a second step. Once enabled, JOVAN requires a fresh two-factor session for vendor API actions.</p></div></div>' +
        '<section class="dashboard-subpanel"><h3>Authenticator app</h3>' +
        (verified
          ? '<p role="status">Two-factor authentication is enabled for this account.</p><button class="button button-outline" id="remove-mfa" type="button" data-factor="' + escape(verified.id) + '">Remove authenticator</button><p class="security-note">Removing it immediately removes the extra sign-in requirement. Keep your recovery options private.</p>'
          : pending
            ? '<p>Finish setting up the authenticator by entering its current code.</p><form id="mfa-verify-form"><label>6-digit code<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,8}" maxlength="8" required></label><button class="button button-primary" type="submit">Verify and enable</button></form>'
            : '<p>Add an authenticator app such as Google Authenticator, Microsoft Authenticator, or 1Password.</p><button class="button button-primary" id="start-mfa" type="button">Set up two-factor sign-in</button>') +
        '<p class="security-note" id="mfa-feedback" role="status"></p><div id="mfa-enrollment" class="hidden"></div></section>';

      const enrollmentRoot = root.querySelector("#mfa-enrollment");
      if (pending) attachChallenge(root, client, pending.id, enrollmentRoot);
      const start = root.querySelector("#start-mfa");
      if (start) start.addEventListener("click", async function () {
        start.disabled = true;
        try {
          const result = await client.auth.mfa.enroll({ factorType: "totp", friendlyName: "JOVAN vendor authenticator" });
          if (result.error) throw result.error;
          if (!result.data.totp || !result.data.totp.qr_code || !result.data.totp.secret) {
            throw new Error("The account service did not return valid authenticator setup details.");
          }
          const qr = result.data.totp.qr_code;
          enrollmentRoot.classList.remove("hidden");
          enrollmentRoot.innerHTML = '<p>Scan this code in your authenticator app. If scanning is unavailable, enter the setup key shown below.</p><img id="mfa-qr" width="180" height="180" alt="Authenticator setup QR code"><p><strong>Setup key:</strong> <code id="mfa-secret"></code></p><form id="mfa-verify-form"><label>6-digit code<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,8}" maxlength="8" required></label><button class="button button-primary" type="submit">Verify and enable</button></form>';
          const image = enrollmentRoot.querySelector("#mfa-qr");
          if (!/^data:image\/svg\+xml(?:;|,)/i.test(qr)) throw new Error("Authenticator QR code format was not accepted.");
          image.src = qr;
          enrollmentRoot.querySelector("#mfa-secret").textContent = result.data.totp.secret;
          attachChallenge(root, client, result.data.id, enrollmentRoot);
        } catch (error) {
          showFeedback(root, error.message);
          start.disabled = false;
        }
      });

      const remove = root.querySelector("#remove-mfa");
      if (remove) remove.addEventListener("click", async function () {
        if (!window.confirm("Remove two-factor authentication from this vendor account?")) return;
        remove.disabled = true;
        try {
          const result = await client.auth.mfa.unenroll({ factorId: remove.dataset.factor });
          if (result.error) throw result.error;
          window.Jovan.toast("Authenticator removed from your account.");
          load(root);
        } catch (error) {
          showFeedback(root, error.message);
          remove.disabled = false;
        }
      });
    } catch (error) {
      root.innerHTML = '<div class="security-error" role="alert"><h2>Account security unavailable</h2><p>' + escape(error.message) + '</p><button class="button button-outline" id="security-retry" type="button">Retry</button></div>';
      root.querySelector("#security-retry").addEventListener("click", function () { load(root); });
    }
  }

  function attachChallenge(root, client, factorId, formRoot) {
    const form = formRoot.querySelector("#mfa-verify-form");
    if (!form) return;
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      const button = form.querySelector("button");
      button.disabled = true;
      try {
        const challenge = await client.auth.mfa.challenge({ factorId: factorId });
        if (challenge.error) throw challenge.error;
        const result = await client.auth.mfa.verify({
          factorId: factorId,
          challengeId: challenge.data.id,
          code: form.elements.code.value.trim()
        });
        if (result.error) throw result.error;
        window.Jovan.toast("Two-factor sign-in is enabled for your vendor account.");
        load(root);
      } catch (error) {
        showFeedback(root, error.message);
        button.disabled = false;
      }
    });
  }

  function showFeedback(root, message) {
    const feedback = root.querySelector("#mfa-feedback");
    if (feedback) feedback.textContent = message || "The security update failed. Try again.";
  }

  document.addEventListener("jovan:dashboard-panel", function (event) {
    if (event.detail.view === "security") load(event.detail.root);
  });
}());
