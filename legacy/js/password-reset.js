(function () {
  "use strict";
  document.addEventListener("DOMContentLoaded", async function () {
    const requestForm = document.getElementById("reset-request-form");
    const passwordForm = document.getElementById("reset-password-form");
    const pinForm = document.getElementById("reset-pin-form");
    const message = document.getElementById("reset-message");
    const intro = document.getElementById("reset-intro");
    const returnLink = document.getElementById("reset-return-link");
    if (!requestForm || !passwordForm || !pinForm || !window.Jovan) return;

    try {
      const supabase = await window.Jovan.getSupabaseClient();
      const sessionResult = await supabase.auth.getSession();
      if (sessionResult.error) throw sessionResult.error;
      const pinResetFlow = new URLSearchParams(location.search).get("flow") === "dashboard-pin";
      if (pinResetFlow) {
        requestForm.classList.add("hidden");
        passwordForm.classList.add("hidden");
        if (returnLink) {
          returnLink.href = "JOVAN/vendor/dashboard.html";
          returnLink.textContent = "Return to vendor dashboard";
        }
        const session = sessionResult.data.session;
        const user = session && session.user;
        const role = user && (user.app_metadata && user.app_metadata.role ||
          user.user_metadata && user.user_metadata.role);
        if (!user || role !== "vendor") {
          message.textContent = "This vendor PIN reset link is invalid or expired. Request a new link from the vendor dashboard.";
          return;
        }
        intro.textContent = "Choose a new 4-digit PIN for your vendor dashboard.";
        pinForm.classList.remove("hidden");
        pinForm.addEventListener("submit", async function (event) {
          event.preventDefault();
          if (!pinForm.reportValidity()) return;
          const pin = document.getElementById("new-dashboard-pin").value;
          const confirmation = document.getElementById("confirm-dashboard-pin").value;
          if (pin !== confirmation) {
            message.textContent = "The two PIN entries must match.";
            document.getElementById("confirm-dashboard-pin").focus();
            return;
          }
          const button = pinForm.querySelector("button");
          button.disabled = true;
          try {
            const response = await fetch("/api/account/delete", {
              method: "POST",
              headers: {
                Authorization: "Bearer " + session.access_token,
                "Content-Type": "application/json"
              },
              body: JSON.stringify({ action: "set_dashboard_pin", pin: pin })
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Could not reset your dashboard PIN.");
            message.textContent = "Your dashboard PIN has been reset. Use the new PIN to unlock your vendor dashboard.";
            pinForm.reset();
            pinForm.classList.add("hidden");
          } catch (error) {
            console.error("Could not reset dashboard PIN:", error);
            message.textContent = error.message || "Could not reset your dashboard PIN. Request a fresh reset link.";
            button.disabled = false;
          }
        });
        return;
      }
      if (sessionResult.data.session || new URLSearchParams(location.search).get("type") === "recovery") {
        requestForm.classList.add("hidden");
        passwordForm.classList.remove("hidden");
        intro.textContent = "Choose a new password with at least 10 characters.";
      }

      requestForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        const email = document.getElementById("reset-email").value.trim().toLowerCase();
        const button = requestForm.querySelector("button");
        button.disabled = true;
        try {
          const result = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: location.origin + "/password-reset.html"
          });
          if (result.error) throw result.error;
          message.textContent = "If an account exists for that address, a password-reset link has been sent.";
        } catch (error) {
          console.error("Could not request password reset:", error.message);
          message.textContent = "Could not request a reset link just now. Please try again shortly.";
        } finally {
          button.disabled = false;
        }
      });

      passwordForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        if (!passwordForm.reportValidity()) return;
        const button = passwordForm.querySelector("button");
        button.disabled = true;
        try {
          const result = await supabase.auth.updateUser({
            password: document.getElementById("new-password").value
          });
          if (result.error) throw result.error;
          message.textContent = "Your password was updated. Return to login and sign in with the new password.";
          passwordForm.reset();
          passwordForm.classList.add("hidden");
        } catch (error) {
          console.error("Could not update password:", error);
          message.textContent = error.message || "Could not update your password. Request a fresh reset link.";
        } finally {
          button.disabled = false;
        }
      });
    } catch (error) {
      console.error("Password recovery is not available:", error);
      message.textContent = "Account recovery is temporarily unavailable. Please return to login and try again later.";
    }
  });
}());
