(function () {
  "use strict";
  const J = window.Jovan;
  document.addEventListener("DOMContentLoaded", function () {
    const form = document.getElementById("auth-form");
    if (!form) return;
    const modeTabs = Array.from(document.querySelectorAll("[data-auth-mode]"));
    const signup = document.getElementById("signup-fields");
    const login = document.getElementById("login-fields");
    const emailInput = document.getElementById("email");
    const passwordInput = document.getElementById("password");
    const loginEmailInput = document.getElementById("login-email");
    const loginPasswordInput = document.getElementById("login-password");
    const signupButton = document.getElementById("signup-button");
    const loginButton = document.getElementById("login-button");
    const migrateLocalAccountButton = document.getElementById("migrate-local-account");
    const message = document.getElementById("auth-message");
    const params = new URLSearchParams(location.search);
    let mode = "signup";
    let localAccountToMigrate = null;
    function getSupabaseClient() {
      return J.getSupabaseClient();
    }
    function setMode(next) {
      if (next !== "login") {
        localAccountToMigrate = null;
        migrateLocalAccountButton.classList.add("hidden");
      }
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
      const profileId = requestedRole === "vendor" ? authUser.id + "-vendor" : authUser.id;
      const profile = Object.assign({}, existing || {}, {
        id: profileId,
        authId: requestedRole === "vendor" ? authUser.id : existing && existing.authId,
        name: String(metadata.full_name || existing && existing.name || authUser.email || "JOVAN member").trim(),
        email: normalizeEmail(authUser.email || existing && existing.email),
        phone: String(metadata.phone || existing && existing.phone || ""),
        role: role,
        delivery: String(metadata.delivery || existing && existing.delivery || ""),
        followed: existing && Array.isArray(existing.followed) ? existing.followed : [],
        createdAt: existing && existing.createdAt || authUser.created_at || new Date().toISOString(),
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
            published: true,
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
      const oldVendorProfileId = requestedRole === "vendor" && existing && existing.role === "vendor" ? existing.id : null;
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
        return target.origin === location.origin && ["store.html", "marketplace.html", "ai-studio.html", "cart.html", "dashboard.html"].indexOf(page) >= 0 ? page + target.search : "";
      } catch (_) { return ""; }
    }
    modeTabs.forEach(function (tab) { tab.addEventListener("click", function () { setMode(tab.dataset.authMode); }); });
    migrateLocalAccountButton.addEventListener("click", prepareLocalAccountMigration);
    form.querySelectorAll('input[name="role"]').forEach(function (input) { input.addEventListener("change", updateRoleFields); });
    if (params.get("role") === "vendor" || params.get("role") === "customer") { form.querySelector('input[value="' + params.get("role") + '"]').checked = true; updateRoleFields(); }
    setMode(params.get("mode") === "login" ? "login" : "signup");
    if (params.get("email")) loginEmailInput.value = params.get("email");
    async function handleSignup() {
      if (!window.JOVAN_SUPABASE_URL || !window.JOVAN_SUPABASE_ANON_KEY) return;
      if (!form.reportValidity()) return;
      message.textContent = "Creating your JOVAN account...";
      signupButton.disabled = true;
      try {
        const supabase = await getSupabaseClient();
        const email = normalizeEmail(emailInput.value);
        const password = passwordInput.value;
        const result = await supabase.auth.signUp({
          email: email,
          password: password,
          options: {
            data: {
              full_name: String(form.elements.name.value).trim(),
              phone: String(form.elements.phone.value).trim(),
              role: String(form.querySelector('input[name="role"]:checked').value),
              business_name: String(form.elements.businessName.value || "").trim(),
              category: String(form.elements.category.value || ""),
              delivery: String(form.elements.delivery.value || "").trim()
            }
          }
        });
        if (result.error) {
          console.error("Supabase signup error:", result.error.message);
          message.textContent = result.error.message;
          return;
        }
        if (result.data.user && Array.isArray(result.data.user.identities) && result.data.user.identities.length === 0) {
          message.textContent = "An account with that email already exists. Log in with it instead.";
          return;
        }
        console.info("User signed up:", result.data.user);
        if (result.data.session) {
          persistSupabaseAccount(result.data.user, true, String(form.querySelector('input[name="role"]:checked').value));
          await J.flush();
          message.textContent = "Your JOVAN account is ready. Taking you to your dashboard...";
          window.setTimeout(function () { location.href = "dashboard.html"; }, 700);
          return;
        }
        if (result.data.user) {
          try {
            persistSupabaseAccount(result.data.user, false, String(form.querySelector('input[name="role"]:checked').value));
            await J.flush();
          } catch (error) {
            console.error("Could not save the JOVAN account profile.", error);
            message.textContent = "Your Supabase account was created, but JOVAN could not save its profile in this browser.";
            return;
          }
        }
        message.textContent = "Your account was created, but Supabase is still requiring email confirmation. Turn off Confirm email in Supabase Authentication settings, then log in.";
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
            message.textContent = "Supabase is still requiring email confirmation. Turn off Confirm email in Supabase Authentication settings, then log in again.";
            return;
          }
          const localAccount = localUsers.find(function (candidate) {
            return matchesIdentifier(candidate, identifier) && candidate.password === password;
          });
          if (localAccount && result.error.code === "invalid_credentials") {
            localAccountToMigrate = localAccount;
            migrateLocalAccountButton.classList.remove("hidden");
            message.textContent = "This JOVAN profile was saved on this device and isn’t connected to an online account yet. Continue with sign-up to connect it and keep your saved details. If you’ve already created an online JOVAN account, use that account’s password.";
          } else {
            message.textContent = result.error.message;
          }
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
  });
}());
