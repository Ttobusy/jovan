(function () {
  "use strict";
  document.addEventListener("DOMContentLoaded", async function () {
    const requestForm = document.getElementById("reset-request-form");
    const passwordForm = document.getElementById("reset-password-form");
    const message = document.getElementById("reset-message");
    const intro = document.getElementById("reset-intro");
    if (!requestForm || !passwordForm || !window.Jovan) return;

    try {
      const supabase = await window.Jovan.getSupabaseClient();
      const sessionResult = await supabase.auth.getSession();
      if (sessionResult.error) throw sessionResult.error;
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
