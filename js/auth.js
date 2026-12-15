(function () {
  "use strict";
  const J = window.Jovan;
  document.addEventListener("DOMContentLoaded", function () {
    const form = document.getElementById("auth-form");
    if (!form) return;
    const storedAccounts = J.read(J.KEYS.users, []);
    if (Array.isArray(storedAccounts)) {
      let removedLegacyPasswords = false;
      storedAccounts.forEach(function (account) {
        if (Object.prototype.hasOwnProperty.call(account, "password")) {
          delete account.password;
          removedLegacyPasswords = true;
        }
      });
      if (removedLegacyPasswords) J.write(J.KEYS.users, storedAccounts);
    }
    const modeTabs = Array.from(document.querySelectorAll("[data-auth-mode]"));
    const signup = document.getElementById("signup-fields");
    const login = document.getElementById("login-fields");
    const emailInput = document.getElementById("email");
    const passwordInput = document.getElementById("password");
    const loginEmailInput = document.getElementById("login-email");
    const loginPasswordInput = document.getElementById("login-password");
    const signupButton = document.getElementById("signup-button");
    const loginButton = document.getElementById("login-button");
    const vendorTermsAccepted = document.getElementById("vendor-terms-accepted");
    const migrateLocalAccountButton = document.getElementById("migrate-local-account");
    const resendConfirmationButton = document.getElementById("resend-confirmation");
    const mfaFields = document.getElementById("mfa-challenge-fields");
    const mfaCodeInput = document.getElementById("mfa-code");
    const message = document.getElementById("auth-message");
    const params = new URLSearchParams(location.search);
    let mode = "signup";
    let localAccountToMigrate = null;
    let pendingMfa = null;
    function getSupabaseClient() {
      return J.getSupabaseClient();
    }
    function setMode(next) {
      pendingMfa = null;
      mfaFields.classList.add("hidden");
      mfaCodeInput.required = false;
      loginPasswordInput.required = next === "login";
      loginEmailInput.required = next === "login";
      loginButton.textContent = "Log in ↗";
      if (next !== "login") {
        localAccountToMigrate = null;
        migrateLocalAccountButton.classList.add("hidden");
      }
      resendConfirmationButton.classList.add("hidden");
      mode = next; signup.classList.toggle("hidden", mode !== "signup"); login.classList.toggle("hidden", mode !== "login");
      signupButton.classList.toggle("hidden", mode !== "signup"); loginButton.classList.toggle("hidden", mode !== "login");
      emailInput.required = mode === "signup";
      passwordInput.required = mode === "signup";
      signup.querySelectorAll("input, select, textarea").forEach(function (field) { field.required = mode === "signup" && ["name", "email", "phone", "password"].indexOf(field.name) >= 0; });
      form.querySelectorAll('input[name="role"]').forEach(function (field) { field.required = mode === "signup"; });
      form.querySelector('[name="identifier"]').required = mode === "login";
      form.querySelector('[name="loginPassword"]').required = mode === "login";
      modeTabs.forEach(function (tab) { tab.classList.toggle("active", tab.dataset.authMode === mode); });
      document.getElementById("auth-title").textContent = mode === "signup" ? "Create your account" : "Welcome back";
      document.getElementById("auth-subtitle").textContent = mode === "signup" ? "A few details and you’re in." : "Pick up right where you left off.";
      message.textContent = "";
      updateRoleFields();
    }
    function prepareLocalAccountMigration() {
      const account = localAccountToMigrate;
      if (!account) return;
      localAccountToMigrate = null;
      migrateLocalAccountButton.classList.add("hidden");
      setMode("signup");
      const savedStore = account.role === "vendor"
        ? J.getStores().find(function (store) { return store.ownerId === account.id; })
        : null;
      const role = account.role === "vendor" || account.role === "customer" ? account.role : "";
      const roleInput = role ? form.querySelector('input[name="role"][value="' + role + '"]') : null;
      if (roleInput) roleInput.checked = true;
      form.elements.name.value = account.name || "";
      emailInput.value = account.email || (loginEmailInput.value.indexOf("@") >= 0 ? loginEmailInput.value.trim() : "");
      form.elements.phone.value = account.phone || (loginEmailInput.value.indexOf("@") < 0 ? loginEmailInput.value.trim() : "");
      passwordInput.value = loginPasswordInput.value;
      form.elements.businessName.value = account.businessName || savedStore && savedStore.name || "";
      form.elements.category.value = account.category || savedStore && savedStore.category || "";
      form.elements.delivery.value = account.delivery || "";
      const savedPaymentMethod = account.preferredPaymentMethod === "direct_transfer" ? "direct_transfer" : "paystack";
      const paymentMethodInput = form.querySelector('input[name="preferredPaymentMethod"][value="' + savedPaymentMethod + '"]');
      if (paymentMethodInput) paymentMethodInput.checked = true;
      updateRoleFields();
      message.textContent = "Review these details and create your JOVAN account to connect this profile and its saved data.";
    }
    function updateRoleFields() {
      const selected = form.querySelector('input[name="role"]:checked');
      document.querySelector(".vendor-fields").classList.toggle("hidden", !selected || selected.value !== "vendor");
      document.querySelector(".customer-fields").classList.toggle("hidden", !selected || selected.value !== "customer");
      form.querySelector('[name="businessName"]').required = mode === "signup" && !!selected && selected.value === "vendor";
      form.querySelector('[name="category"]').required = mode === "signup" && !!selected && selected.value === "vendor";
      form.querySelector('[name="delivery"]').required = mode === "signup" && !!selected && selected.value === "customer";
      form.querySelectorAll('input[name="preferredPaymentMethod"]').forEach(function (field) {
        field.required = mode === "signup" && !!selected && selected.value === "customer";
      });
      if (vendorTermsAccepted) vendorTermsAccepted.required = mode === "signup" && !!selected && selected.value === "vendor";
    }
    function normalizePhone(value) {
      const digits = String(value || "").replace(/\D/g, "");
      return digits.indexOf("234") === 0 ? "0" + digits.slice(3) : digits;
    }
    function phoneLoginDisabled(error) {
      return !!error && /phone logins? (?:are )?disabled/i.test(String(error.message || ""));
    }
    function supabasePhone(value) {
      const input = String(value || "").trim();
      const digits = input.replace(/\D/g, "");
      if (!digits) return "";
      if (input.charAt(0) === "+") return "+" + digits;
      if (digits.indexOf("234") === 0) return "+" + digits;
      if (digits.charAt(0) === "0") return "+234" + digits.slice(1);
      return "+" + digits;
    }
    function normalizeEmail(value) { return String(value || "").trim().toLowerCase(); }
    function authEmailRateLimitMessage(error) {
      const code = String(error && error.code || "");
      const detail = String(error && error.message || "");
      if (!/over_email_send_rate_limit|email.*rate.?limit|rate.?limit.*email/i.test(code + " " + detail)) return "";
      return "Supabase has temporarily stopped sending JOVAN confirmation emails because this project's email quota is exhausted. Please stop retrying and try again after the quota resets. The site owner must configure custom SMTP in Supabase Authentication → SMTP Settings and increase the email sending limit. If you already submitted signup, check your inbox before trying again.";
    }
    function matchesIdentifier(user, identifier) {
      if (identifier.indexOf("@") >= 0) return normalizeEmail(user.email) === normalizeEmail(identifier);
      const phone = normalizePhone(identifier);
      return !!phone && normalizePhone(user.phone) === phone;
    }
    function persistSupabaseAccount(authUser, activateSession, requestedRole) {
      const metadata = authUser.user_metadata || {};
      const storedUsers = J.read(J.KEYS.users, []);
      const users = Array.isArray(storedUsers) ? storedUsers : [];
      const customerExisting = users.find(function (item) {
        return item.id === authUser.id || normalizeEmail(item.email) === normalizeEmail(authUser.email);
      });
      const vendorExisting = requestedRole === "vendor"
        ? users.find(function (item) {
          return item.role === "vendor" && normalizeEmail(item.email) === normalizeEmail(authUser.email);
        })
        : null;
      const existing = vendorExisting || customerExisting;
      const roleValue = requestedRole || metadata.role || existing && existing.role;
      const role = roleValue === "vendor" ? "vendor" : "customer";
      const profileId = role === "vendor" ? authUser.id + "-vendor" : authUser.id;
      const savedPaymentMethod = metadata.jovan_preferred_payment_method || existing && existing.preferredPaymentMethod;
      const profile = Object.assign({}, existing || {}, {
        id: profileId,
        authId: role === "vendor" ? authUser.id : existing && existing.authId,
        name: String(metadata.full_name || existing && existing.name || authUser.email || "JOVAN member").trim(),
        email: normalizeEmail(authUser.email || existing && existing.email),
        phone: String(metadata.phone || existing && existing.phone || ""),
        role: role,
        delivery: String(metadata.delivery || existing && existing.delivery || ""),
        preferredPaymentMethod: role === "customer" && savedPaymentMethod === "direct_transfer" ? "direct_transfer" : "paystack",
        followed: existing && Array.isArray(existing.followed) ? existing.followed : [],
        createdAt: existing && existing.createdAt || authUser.created_at || new Date().toISOString(),
        vendorTermsVersion: metadata.jovan_vendor_terms_version || existing && existing.vendorTermsVersion || "",
        vendorTermsAcceptedAt: metadata.jovan_vendor_terms_accepted_at || existing && existing.vendorTermsAcceptedAt || "",
        vendorTrialStartedAt: metadata.jovan_vendor_terms_accepted_at
          ? authUser.created_at || existing && existing.vendorTrialStartedAt || metadata.jovan_vendor_terms_accepted_at
          : existing && existing.vendorTrialStartedAt || "",
        vendorPlan: metadata.jovan_vendor_plan || existing && existing.vendorPlan || "",
        authProvider: "supabase"
      });
      delete profile.password;
      if (existing && existing.id !== profileId && (requestedRole !== "vendor" || existing.role === "vendor")) {
        [
          [J.KEYS.orders, ["customerId", "vendorId"]],
          [J.KEYS.inquiries, ["customerId", "vendorId"]],
          [J.KEYS.broadcasts, ["ownerId"]],
          [J.KEYS.notifications, ["userId", "actorId"]]
        ].forEach(function (entry) {
          const records = J.read(entry[0], []);
          if (!Array.isArray(records)) return;
          let changed = false;
          const migrated = records.map(function (record) {
            const copy = Object.assign({}, record);
            entry[1].forEach(function (field) {
              if (copy[field] === existing.id) {
                copy[field] = authUser.id;
                changed = true;
              }
            });
            return copy;
          });
          if (changed) J.write(entry[0], migrated);
        });
        [[J.KEYS.follows, "followed"], [J.KEYS.wishlist, "wishlist"]].forEach(function (entry) {
          const records = J.read(entry[0], {});
          if (!records || typeof records !== "object" || Array.isArray(records) || !Object.prototype.hasOwnProperty.call(records, existing.id)) return;
          if (!Object.prototype.hasOwnProperty.call(records, authUser.id)) records[authUser.id] = records[existing.id];
          delete records[existing.id];
          J.write(entry[0], records);
        });
      }
      if (role === "vendor" && activateSession) {
        const stores = J.getStores();
        let store = stores.find(function (item) { return item.ownerId === authUser.id; });
        const sourceOwnerId = existing && (existing.authId || existing.id);
        if (!store && sourceOwnerId) store = stores.find(function (item) { return item.ownerId === sourceOwnerId; });
        if (!store && existing && existing.storeId) store = stores.find(function (item) { return item.id === existing.storeId; });
        if (!store) {
          store = {
            id: authUser.id + "-store",
            ownerId: authUser.id,
            name: String(metadata.business_name || profile.name + "'s Store").trim(),
            category: String(metadata.category || "Other"),
            description: "A new independent business on JOVAN.",
            theme: "#c68b55",
            products: [],
            portfolio: [],
            published: false,
            createdAt: new Date().toISOString()
          };
          stores.push(store);
        } else {
          store = Object.assign({}, store, { ownerId: authUser.id });
          const index = stores.findIndex(function (item) { return item.id === store.id; });
          stores[index] = store;
        }
        profile.storeId = store.id;
        if (!J.write(J.KEYS.stores, stores)) throw new Error("Could not save your store profile in this browser.");
      }
      const oldVendorProfileId = role === "vendor" && existing && existing.role === "vendor" ? existing.id : null;
      const updatedUsers = users.filter(function (item) {
        return item.id !== profileId && (!oldVendorProfileId || item.id !== oldVendorProfileId);
      });
      updatedUsers.push(profile);
      if (!J.write(J.KEYS.users, updatedUsers)) throw new Error("Could not save your account profile in this browser.");
      if (activateSession) {
        if (!J.write(J.KEYS.session, profile)) throw new Error("Could not start your JOVAN session.");
      }
      return profile;
    }
    function returnPath() {
      const requested = params.get("next");
      if (!requested) return "";
      try {
        const target = new URL(requested, location.href);
        const page = target.pathname.split("/").pop();
        return target.origin === location.origin && ["store.html", "marketplace.html", "ai-studio.html", "ai-studio-payment.html", "cart.html", "dashboard.html", "customer-dashboard.html"].indexOf(page) >= 0 ? page + target.search : "";
      } catch (_) { return ""; }
    }
    function showMfaChallenge(client, factorId, challengeId) {
      pendingMfa = { client: client, factorId: factorId, challengeId: challengeId };
      mfaFields.classList.remove("hidden");
      mfaCodeInput.required = true;
      loginPasswordInput.required = false;
      loginEmailInput.required = false;
      loginButton.textContent = "Verify code";
      message.textContent = "Two-factor authentication is enabled. Enter the code from your authenticator app.";
      mfaCodeInput.focus();
    }
    async function beginMfaChallenge(client) {
      const factorResult = await client.auth.mfa.listFactors();
      if (factorResult.error) throw factorResult.error;
      const factor = (factorResult.data.totp || []).find(function (item) { return item.status === "verified"; });
      if (!factor) throw new Error("A verified authenticator factor was not found. Contact JOVAN support.");
      const challengeResult = await client.auth.mfa.challenge({ factorId: factor.id });
      if (challengeResult.error) throw challengeResult.error;
      showMfaChallenge(client, factor.id, challengeResult.data.id);
    }
    async function completeMfaLogin() {
      const result = await pendingMfa.client.auth.mfa.verify({
        factorId: pendingMfa.factorId,
        challengeId: pendingMfa.challengeId,
        code: mfaCodeInput.value.trim()
      });
      if (result.error) throw result.error;
      const sessionResult = await pendingMfa.client.auth.getSession();
      if (sessionResult.error || !sessionResult.data.session) {
        throw sessionResult.error || new Error("Two-factor sign-in could not be completed.");
      }
      const authUser = sessionResult.data.session.user;
      pendingMfa = null;
      persistSupabaseAccount(authUser, true, params.get("role") === "vendor" ? "vendor" : "");
      await J.flush();
      location.href = returnPath() || "dashboard.html";
    }
    modeTabs.forEach(function (tab) { tab.addEventListener("click", function () { setMode(tab.dataset.authMode); }); });
    migrateLocalAccountButton.addEventListener("click", prepareLocalAccountMigration);
    resendConfirmationButton.addEventListener("click", async function () {
      const email = normalizeEmail(loginEmailInput.value);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        message.textContent = "Enter the email address you used to sign up.";
        return;
      }
      resendConfirmationButton.disabled = true;
      try {
        const supabase = await getSupabaseClient();
        const result = await supabase.auth.resend({ type: "signup", email: email });
        if (result.error) throw result.error;
        message.textContent = "If the account is waiting for confirmation, Supabase has sent a new email. Check your inbox and spam folder.";
      } catch (error) {
        console.error("Could not resend confirmation email:", error.message);
        message.textContent = authEmailRateLimitMessage(error) ||
          "Could not resend the confirmation email just now. If the account is waiting for confirmation, try again shortly.";
      } finally {
        resendConfirmationButton.disabled = false;
      }
    });
    form.querySelectorAll('input[name="role"]').forEach(function (input) { input.addEventListener("change", updateRoleFields); });
    if (params.get("role") === "vendor" || params.get("role") === "customer") { form.querySelector('input[value="' + params.get("role") + '"]').checked = true; updateRoleFields(); }
    setMode(params.get("mode") === "login" ? "login" : "signup");
    if (params.get("email")) loginEmailInput.value = params.get("email");
    if (params.get("mfa") === "1") {
      setMode("login");
      getSupabaseClient().then(beginMfaChallenge).catch(function (error) {
        console.error("Could not start two-factor verification:", error);
        message.textContent = error.message || "Two-factor verification could not start. Sign in again.";
      });
    }
    async function handleSignup() {
      if (!window.JOVAN_SUPABASE_URL || !window.JOVAN_SUPABASE_ANON_KEY) return;
      if (!form.reportValidity()) return;
      message.textContent = "Creating your JOVAN account...";
      signupButton.disabled = true;
      try {
        const supabase = await getSupabaseClient();
        const email = normalizeEmail(emailInput.value);
        const password = passwordInput.value;
        const role = String(form.querySelector('input[name="role"]:checked').value);
        const preferredPaymentMethod = role === "customer"
          ? String(form.querySelector('input[name="preferredPaymentMethod"]:checked').value)
          : "paystack";
        const termsAcceptedAt = role === "vendor" ? new Date().toISOString() : "";
        const confirmationUrl = new URL("/auth.html?mode=login", location.origin);
        if (role === "vendor") {
          confirmationUrl.searchParams.set("role", "vendor");
          confirmationUrl.searchParams.set("next", "dashboard.html?tutorial=vendor");
        }
        const result = await supabase.auth.signUp({
          email: email,
          password: password,
          options: {
            data: {
              full_name: String(form.elements.name.value).trim(),
              phone: String(form.elements.phone.value).trim(),
              role: role,
              jovan_preferred_payment_method: role === "customer" ? preferredPaymentMethod : "",
              business_name: String(form.elements.businessName.value || "").trim(),
              category: String(form.elements.category.value || ""),
              delivery: String(form.elements.delivery.value || "").trim(),
              jovan_vendor_terms_version: role === "vendor" ? "2026-12-14" : "",
              jovan_vendor_terms_accepted_at: termsAcceptedAt
            },
            emailRedirectTo: confirmationUrl.href
          }
        });
        if (result.error) {
          console.error("Supabase signup error:", result.error.message);
          message.textContent = authEmailRateLimitMessage(result.error) || result.error.message;
          return;
        }
        if (result.data.user && Array.isArray(result.data.user.identities) && result.data.user.identities.length === 0) {
          message.textContent = "An account with that email already exists. Log in with it instead.";
          return;
        }
        console.info("User signed up:", result.data.user);
        if (result.data.session) {
          if (!result.data.user.email_confirmed_at) {
            await supabase.auth.signOut({ scope: "local" });
            loginEmailInput.value = email;
            message.textContent = "Confirm your email address before using this account. Check your inbox or request a new confirmation email.";
            resendConfirmationButton.classList.remove("hidden");
            return;
          }
          persistSupabaseAccount(result.data.user, true, role);
          await J.flush();
          message.textContent = role === "vendor"
            ? "Your vendor account is ready. Opening your dashboard..."
            : "Your JOVAN account is ready. Opening your account...";
          window.setTimeout(function () {
            const dashboardPath = role === "vendor" ? "dashboard.html?tutorial=vendor" : "dashboard.html";
            location.href = dashboardPath;
          }, 700);
          return;
        }
        if (result.data.user) {
          try {
            persistSupabaseAccount(result.data.user, false, role);
            await J.flush();
          } catch (error) {
            console.error("Could not save the JOVAN account profile.", error);
            message.textContent = "Your Supabase account was created, but JOVAN could not save its profile in this browser.";
            return;
          }
        }
        loginEmailInput.value = email;
        message.textContent = role === "vendor"
          ? "Your vendor account was created. Confirm your email, then sign in to open your dashboard and finish setting up your store."
          : "Your account was created. Check your email and confirm the address before logging in.";
        resendConfirmationButton.classList.remove("hidden");
      } catch (error) {
        console.error("Supabase signup failed.", error);
        message.textContent = "Could not connect to Supabase. Check the project URL, anon key, and network connection.";
      } finally {
        signupButton.disabled = false;
      }
    }
    async function handleLogin() {
      if (!window.JOVAN_SUPABASE_URL || !window.JOVAN_SUPABASE_ANON_KEY) return;
      if (!form.reportValidity()) return;
      if (pendingMfa) {
        loginButton.disabled = true;
        try {
          await completeMfaLogin();
        } catch (error) {
          console.error("Vendor two-factor sign-in failed:", error);
          message.textContent = error.message || "That authenticator code could not be verified. Try the current code again.";
        } finally {
          loginButton.disabled = false;
        }
        return;
      }
      const identifier = loginEmailInput.value.trim();
      const password = loginPasswordInput.value;
      localAccountToMigrate = null;
      migrateLocalAccountButton.classList.add("hidden");
      const isEmail = identifier.indexOf("@") >= 0;
      const email = normalizeEmail(identifier);
      const phone = supabasePhone(identifier);
      if (isEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { message.textContent = "Enter a valid email address."; return; }
      if (!isEmail && !/^\+[1-9]\d{6,14}$/.test(phone)) { message.textContent = "Enter a valid phone number, including its country code."; return; }
      if (!J.write(J.KEYS.session, null)) { message.textContent = "Could not safely clear the previous JOVAN session."; return; }
      message.textContent = "Logging in...";
      loginButton.disabled = true;
      try {
        const supabase = await getSupabaseClient();
        const storedUsers = J.read(J.KEYS.users, []);
        const localUsers = Array.isArray(storedUsers) ? storedUsers : [];
        let result = await supabase.auth.signInWithPassword(
          isEmail ? { email: email, password: password } : { phone: phone, password: password }
        );
        if (result.error && !isEmail && phoneLoginDisabled(result.error)) {
          const localPhoneAccount = localUsers.find(function (candidate) {
            return matchesIdentifier(candidate, identifier) && candidate.email;
          });
          if (!localPhoneAccount) {
            message.textContent = "Phone sign-in is disabled in this Supabase project. Use your account email, or enable phone authentication in Supabase for phone login.";
            return;
          }
          result = await supabase.auth.signInWithPassword({
            email: normalizeEmail(localPhoneAccount.email),
            password: password
          });
        }
        if (result.error) {
          console.error("Supabase login error:", result.error.message);
          if (result.error.code === "email_not_confirmed") {
            message.textContent = "Confirm your email address before logging in. You can resend the confirmation email below.";
            resendConfirmationButton.classList.toggle("hidden", !isEmail);
            return;
          }
          const localAccount = localUsers.find(function (candidate) {
            return matchesIdentifier(candidate, identifier);
          });
          if (localAccount && result.error.code === "invalid_credentials") {
            localAccountToMigrate = localAccount;
            migrateLocalAccountButton.classList.remove("hidden");
            message.textContent = "A saved profile exists on this device. Legacy browser passwords are no longer used for sign-in. Reconnect it with a verified JOVAN account, or reset your password if you already registered online.";
          } else {
            message.textContent = result.error.message;
          }
          return;
        }
        if (!result.data.user.email || !result.data.user.email_confirmed_at) {
          await supabase.auth.signOut({ scope: "local" });
          loginEmailInput.value = result.data.user.email || identifier;
          message.textContent = "Confirm your email address before logging in. You can resend the confirmation email below.";
          resendConfirmationButton.classList.remove("hidden");
          return;
        }
        const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (assurance.error) throw assurance.error;
        if (assurance.data.nextLevel === "aal2" && assurance.data.currentLevel !== "aal2") {
          await beginMfaChallenge(supabase);
          return;
        }
        console.info("User logged in:", result.data.user);
        persistSupabaseAccount(result.data.user, true, params.get("role") === "vendor" ? "vendor" : "");
        await J.flush();
        location.href = returnPath() || "dashboard.html";
      } catch (error) {
        console.error("Supabase login failed.", error);
        message.textContent = error.message || "Could not log in. Check your account details and try again.";
      } finally {
        loginButton.disabled = false;
      }
    }
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (!window.JOVAN_SUPABASE_URL || !window.JOVAN_SUPABASE_ANON_KEY) {
        message.textContent = "JOVAN sign-in is not available because its account service is not configured.";
        return;
      }
      if (mode === "signup") await handleSignup();
      else await handleLogin();
    });

    const hasVendorConfirmationCallback = params.get("role") === "vendor" &&
      (params.has("code") || /(?:^|[#&])access_token=/.test(location.hash));
    if (hasVendorConfirmationCallback) {
      message.textContent = "Finishing your email confirmation…";
      getSupabaseClient().then(async function (supabase) {
        const sessionResult = await supabase.auth.getSession();
        if (sessionResult.error) throw sessionResult.error;
        const session = sessionResult.data.session;
        if (!session || !session.user) {
          setMode("login");
          message.textContent = "Your email link was opened. Log in to continue to your vendor dashboard.";
          return;
        }
        if (!session.user.email_confirmed_at) {
          await supabase.auth.signOut({ scope: "local" });
          setMode("login");
          message.textContent = "Confirm your email address before continuing. Check your inbox or request a new confirmation email.";
          resendConfirmationButton.classList.remove("hidden");
          return;
        }
        persistSupabaseAccount(session.user, true, "vendor");
        await J.flush();
        location.replace(returnPath() || "dashboard.html");
      }).catch(function (error) {
        console.error("Could not finish vendor email confirmation:", error);
        message.textContent = "Email confirmation could not finish automatically. Log in with your confirmed vendor account to continue to the dashboard.";
      });
    }
  });
}());
