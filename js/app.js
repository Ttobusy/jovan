(function () {
  "use strict";
  const KEYS = { users: "jovan.users", session: "jovan.session", stores: "jovan.stores", orders: "jovan.orders", inquiries: "jovan.inquiries", notifications: "jovan.notifications", broadcasts: "jovan.broadcasts", follows: "jovan.follows", wishlist: "jovan.wishlist", cart: "jovan.cart" };
  const DATABASE_NAME = "jovan-browser-database";
  const DATABASE_KEYS = [KEYS.users, KEYS.stores, KEYS.orders, KEYS.inquiries, KEYS.notifications, KEYS.broadcasts, KEYS.follows, KEYS.wishlist, KEYS.cart];
  let writeQueue = Promise.resolve();
  let databaseReady = Promise.resolve(null);
  let supabaseClientPromise = null;
  function read(key, fallback) { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch (error) { console.error("Could not read JOVAN local data", error); return fallback; } }
  function persistRecord(database, key, value) {
    return new Promise(function (resolve, reject) {
      const transaction = database.transaction("records", "readwrite");
      transaction.objectStore("records").put({ key: key, value: value });
      transaction.oncomplete = function () { resolve(); };
      transaction.onerror = function () { reject(transaction.error || new Error("The browser database write failed.")); };
      transaction.onabort = function () { reject(transaction.error || new Error("The browser database write was cancelled.")); };
    });
  }
  function hydrateDatabase(database) {
    return new Promise(function (resolve, reject) {
      const transaction = database.transaction("records", "readwrite");
      const records = transaction.objectStore("records");
      const request = records.getAll();
      request.onsuccess = function () {
        const saved = {};
        request.result.forEach(function (record) { saved[record.key] = record.value; });
        DATABASE_KEYS.forEach(function (key) {
          const raw = localStorage.getItem(key);
          if (raw === null && Object.prototype.hasOwnProperty.call(saved, key)) {
            localStorage.setItem(key, JSON.stringify(saved[key]));
          } else if (raw !== null) {
            try { records.put({ key: key, value: JSON.parse(raw) }); }
            catch (error) { console.error("Could not mirror JOVAN data into the browser database", error); }
          }
        });
      };
      request.onerror = function () { reject(request.error || new Error("Could not read the JOVAN browser database.")); };
      transaction.oncomplete = function () { resolve(database); };
      transaction.onerror = function () { reject(transaction.error || new Error("Could not hydrate JOVAN data.")); };
      transaction.onabort = function () { reject(transaction.error || new Error("JOVAN database hydration was cancelled.")); };
    });
  }
  function openDatabase() {
    if (!window.indexedDB) return Promise.resolve(null);
    return new Promise(function (resolve, reject) {
      const request = window.indexedDB.open(DATABASE_NAME, 1);
      request.onupgradeneeded = function () {
        if (!request.result.objectStoreNames.contains("records")) request.result.createObjectStore("records", { keyPath: "key" });
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error || new Error("Could not open the JOVAN browser database.")); };
      request.onblocked = function () { reject(new Error("The JOVAN browser database is blocked by another tab.")); };
    }).then(hydrateDatabase).catch(function (error) {
      console.error("Could not initialize the JOVAN browser database; localStorage remains available.", error);
      window.setTimeout(function () { toast("Browser database unavailable; changes are saved in local browser storage only.", true); }, 0);
      return null;
    });
  }
  function persistWrite(key, value) {
    if (DATABASE_KEYS.indexOf(key) < 0) return;
    writeQueue = writeQueue.then(function () { return databaseReady; }).then(function (database) {
      return database ? persistRecord(database, key, value) : undefined;
    }).catch(function (error) {
      console.error("Could not persist JOVAN data in the browser database", error);
      toast("The browser database could not save this update.", true);
    });
  }
  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      if (key === KEYS.stores) document.dispatchEvent(new CustomEvent("jovan:stores"));
      if (key === KEYS.wishlist) document.dispatchEvent(new CustomEvent("jovan:wishlist"));
      persistWrite(key, value);
      return true;
    } catch (error) {
      console.error("Could not save JOVAN local data", error);
      toast("Could not save changes in this browser.", true);
      return false;
    }
  }
  function whenReady() { return databaseReady; }
  function flush() { return writeQueue; }
  function getSupabaseClient() {
    const url = window.JOVAN_SUPABASE_URL;
    const anonKey = window.JOVAN_SUPABASE_ANON_KEY;
    if (!url || !anonKey) return Promise.resolve(null);
    if (!supabaseClientPromise) {
      if (window.supabase && typeof window.supabase.createClient === "function") {
        supabaseClientPromise = Promise.resolve(window.supabase.createClient(url, anonKey));
      } else {
        supabaseClientPromise = import("https://esm.sh/@supabase/supabase-js@2").then(function (module) {
          return module.createClient(url, anonKey);
        });
      }
    }
    return supabaseClientPromise;
  }
  databaseReady = openDatabase().then(function (database) {
    let usersChanged = false;
    let sessionChanged = false;
    const users = read(KEYS.users, []);
    if (Array.isArray(users)) {
      users.forEach(function (user) {
        if (user && Object.prototype.hasOwnProperty.call(user, "password")) {
          delete user.password;
          usersChanged = true;
        }
      });
      if (usersChanged) localStorage.setItem(KEYS.users, JSON.stringify(users));
    }
    const session = read(KEYS.session, null);
    if (session && Object.prototype.hasOwnProperty.call(session, "password")) {
      delete session.password;
      localStorage.setItem(KEYS.session, JSON.stringify(session));
      sessionChanged = true;
    }
    const cleanupWrites = [];
    if (database && usersChanged) cleanupWrites.push(persistRecord(database, KEYS.users, users));
    if (database && sessionChanged) cleanupWrites.push(persistRecord(database, KEYS.session, session));
    if (cleanupWrites.length) {
      return Promise.all(cleanupWrites).then(function () { return database; });
    }
    return database;
  }).catch(function (error) {
    console.error("Could not remove legacy browser password fields:", error);
    return null;
  });
  databaseReady.then(async function () {
    if (/\/(?:auth|password-reset)\.html$/.test(location.pathname)) return;
    try {
      const client = await getSupabaseClient();
      if (!client) return;
      const sessionResult = await client.auth.getSession();
      if (sessionResult.error || !sessionResult.data.session) return;
      const authUser = sessionResult.data.session.user;
      if (!authUser.app_metadata || authUser.app_metadata.role !== "vendor") return;
      const assurance = await client.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assurance.error || assurance.data.nextLevel !== "aal2" || assurance.data.currentLevel === "aal2") return;
      const target = location.pathname + location.search + location.hash;
      location.replace("auth.html?mode=login&mfa=1&next=" + encodeURIComponent(target));
    } catch (error) {
      console.error("Could not check vendor two-factor session:", error);
    }
  });
  function currentUser() { const user = read(KEYS.session, null); return user && user.id ? user : null; }
  function getStores() { const stores = read(KEYS.stores, []); return Array.isArray(stores) ? stores.filter(function (store) { return store && store.ownerId && String(store.ownerId).indexOf("seed-owner-") !== 0; }) : []; }
  function getOrders() { return read(KEYS.orders, []); }
  function getCart(user) {
    const activeUser = user || currentUser();
    const all = read(KEYS.cart, {});
    return activeUser && all && Array.isArray(all[activeUser.id]) ? all[activeUser.id] : [];
  }
  function setCart(items, user) {
    const activeUser = user || currentUser();
    if (!activeUser) return false;
    const all = read(KEYS.cart, {});
    const next = all && typeof all === "object" && !Array.isArray(all) ? all : {};
    next[activeUser.id] = Array.isArray(items) ? items : [];
    if (!write(KEYS.cart, next)) return false;
    document.dispatchEvent(new CustomEvent("jovan:cart"));
    return true;
  }
  function escapeHtml(value) { return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]; }); }
  function toast(message, error) { const root = document.getElementById("toast-root"); if (!root) return; const item = document.createElement("div"); item.className = "toast" + (error ? " error" : ""); item.textContent = message; root.appendChild(item); window.setTimeout(function () { item.remove(); }, 3600); }
  function formatMoney(amount, currency) { const unit = currency || "NGN"; try { return new Intl.NumberFormat("en-NG", { style: "currency", currency: unit, maximumFractionDigits: 0 }).format(Number(amount) || 0); } catch (_) { return (unit === "USD" ? "$" : "₦") + (Number(amount) || 0).toLocaleString(); } }
  function addNotification(userId, title, body, type, related) {
    const all = read(KEYS.notifications, []);
    const current = currentUser();
    const notice = { id: "n-" + Date.now() + Math.random().toString(16).slice(2), userId: userId, title: title, body: body, type: type || "update", at: new Date().toISOString(), read: false, actorId: current ? current.id : "" };
    if (related && related.id) notice.relatedId = related.id;
    if (related && related.storeId) notice.relatedStoreId = related.storeId;
    if (related && related.updateId) notice.updateId = related.updateId;
    all.unshift(notice);
    write(KEYS.notifications, all);
    document.dispatchEvent(new CustomEvent("jovan:notifications"));
  }
  function announceUpdate(updateId, title, body) {
    const all = read(KEYS.notifications, []);
    const notices = Array.isArray(all) ? all : [];
    const users = read(KEYS.users, []);
    const targets = Array.isArray(users) ? users.slice() : [];
    const current = currentUser();
    if (current && !targets.some(function (user) { return user.id === current.id; })) targets.push(current);
    let changed = false;
    targets.forEach(function (user) {
      if (!user || !user.id || notices.some(function (notice) {
        return notice.userId === user.id && notice.updateId === updateId;
      })) return;
      notices.unshift({
        id: "n-" + Date.now() + Math.random().toString(16).slice(2),
        userId: user.id,
        title: title,
        body: body,
        type: "website-update",
        updateId: updateId,
        at: new Date().toISOString(),
        read: false,
        actorId: ""
      });
      changed = true;
    });
    if (changed) {
      write(KEYS.notifications, notices);
      document.dispatchEvent(new CustomEvent("jovan:notifications"));
    }
  }
  function requireUser(nextPage) { const user = currentUser(); if (!user) { location.href = "auth.html?mode=login" + (nextPage ? "&next=" + encodeURIComponent(nextPage) : ""); return null; } return user; }
  function updateCartCount(user) {
    const count = user ? getCart(user).reduce(function (total, item) { return total + (Number(item.quantity) || 0); }, 0) : 0;
    document.querySelectorAll(".cart-count").forEach(function (counter) {
      counter.textContent = count ? String(count) : "";
      counter.classList.toggle("has-items", count > 0);
    });
  }
  function ensureMemberActions(user) {
    const actions = document.querySelector(".header-actions");
    if (!actions) return;
    let cart = actions.querySelector(".cart-link");
    if (!cart) {
      cart = document.createElement("a");
      cart.className = "icon-button cart-link";
      cart.setAttribute("aria-label", "Open shopping cart");
      cart.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h2l2.2 11.2a2 2 0 0 0 2 1.6h8.5a2 2 0 0 0 1.9-1.4L22 8H6"/><circle cx="10" cy="20" r="1"/><circle cx="18" cy="20" r="1"/></svg><span class="cart-count"></span>';
      const notification = actions.querySelector(".notification-trigger");
      actions.insertBefore(cart, notification || actions.firstChild);
    }
    cart.href = user ? "cart.html" : "auth.html?mode=login&next=cart.html";
    let vendorEntry = actions.querySelector(".vendor-entry");
    if (!vendorEntry) {
      vendorEntry = document.createElement("a");
      vendorEntry.className = "vendor-entry button button-outline";
      vendorEntry.href = "dashboard.html";
      vendorEntry.textContent = "Vendor tools coming soon";
      vendorEntry.setAttribute("aria-label", "Dashboard tools are being rebuilt");
      actions.appendChild(vendorEntry);
    }
    const settingUpVendor = new URLSearchParams(location.search).get("mode") === "vendor-setup";
    vendorEntry.classList.toggle("hidden", !user || user.role !== "customer" || settingUpVendor);
    if (user && user.role === "vendor") {
      vendorEntry.href = "/JOVAN/vendor/index.html";
      vendorEntry.textContent = "Dashboard";
      vendorEntry.setAttribute("aria-label", "Open your dashboard");
    } else if (user && user.role === "customer") {
      vendorEntry.href = "auth.html?role=vendor";
      vendorEntry.textContent = "Start selling";
      vendorEntry.setAttribute("aria-label", "Create a vendor account");
    }
    updateCartCount(user);
  }
  function updateHomeActions(user) {
    const join = document.getElementById("join-vendor-cta");
    const shop = document.getElementById("shop-customer-cta");
    const dashboard = document.getElementById("dashboard-home-cta");
    if (!user) return;
    if (join) join.classList.add("hidden");
    document.querySelectorAll(".vendor-signup-cta").forEach(function (link) { link.classList.add("hidden"); });
    if (shop) {
      shop.href = "marketplace.html";
      shop.innerHTML = "Explore the Marketplace <span>→</span>";
    }
    if (dashboard) {
      if (user.role === "vendor") {
        dashboard.href = "/JOVAN/vendor/index.html";
        dashboard.innerHTML = 'Open dashboard <span>↗</span>';
        dashboard.classList.remove("hidden");
      } else if (user.role === "customer") {
        dashboard.href = "customer-dashboard.html";
        dashboard.innerHTML = 'Open my account <span>↗</span>';
        dashboard.classList.remove("hidden");
      } else if (user.role === "admin") {
        dashboard.href = "admin-dashboard.html";
        dashboard.innerHTML = 'Open dashboard <span>↗</span>';
        dashboard.classList.remove("hidden");
      }
    }
  }
  function navigateAccount() {
    const user = currentUser();
    document.querySelectorAll(".nav-account").forEach(function (link) {
      if (link.id === "logout-button") return;
      link.classList.remove("hidden");
      link.textContent = !user ? "Log in" : user.role === "customer" ? "My account" : "Dashboard";
      link.href = !user ? "auth.html" : user.role === "customer" ? "customer-dashboard.html" : user.role === "vendor" ? "/JOVAN/vendor/index.html" : "admin-dashboard.html";
    });
    const logout = document.getElementById("logout-button");
    if (logout) logout.classList.toggle("hidden", !user);
    ensureMemberActions(user);
    updateHomeActions(user);
  }
  function initAccountSignOut() {
    const button = document.getElementById("logout-button");
    if (!button) return;
    button.addEventListener("click", async function () {
      button.disabled = true;
      localStorage.removeItem(KEYS.session);
      try {
        const supabase = await getSupabaseClient();
        if (supabase) {
          const result = await supabase.auth.signOut({ scope: "local" });
          if (result.error) {
            console.error("Could not end the Supabase session:", result.error.message);
            toast("Your JOVAN session ended, but Supabase could not sign out completely.", true);
          }
        }
      } catch (error) {
        console.error("Could not end the Supabase session:", error);
        toast("Your JOVAN session ended, but Supabase sign-out failed.", true);
      }
      location.href = "how-it-works.html";
    });
  }
  function initMobileNav() {
    const nav = document.querySelector(".main-nav");
    if (!nav) return;
    nav.id = nav.id || "main-navigation";
    nav.setAttribute("aria-label", "Primary navigation");
    document.querySelectorAll(".menu-toggle").forEach(function (button) {
      button.setAttribute("aria-controls", nav.id);
      button.addEventListener("click", function () {
        const open = nav.classList.toggle("open");
        button.setAttribute("aria-expanded", String(open));
      });
      nav.querySelectorAll("a").forEach(function (link) {
        link.addEventListener("click", function () {
          nav.classList.remove("open");
          button.setAttribute("aria-expanded", "false");
        });
      });
    });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape" || !nav.classList.contains("open")) return;
      nav.classList.remove("open");
      document.querySelectorAll(".menu-toggle").forEach(function (button) {
        button.setAttribute("aria-expanded", "false");
        button.focus();
      });
    });
  }
  function ensureSupportContact() {
    if (document.querySelector(".jovan-support-shortcut")) return;
    const link = document.createElement("a");
    link.className = "jovan-support-shortcut";
    link.href = "/support.html";
    link.setAttribute("aria-label", "Contact JOVAN Support");
    link.innerHTML = '<span aria-hidden="true">?</span> Contact Support';
    document.body.appendChild(link);
  }
  window.Jovan = {
    KEYS: KEYS, read: read, write: write, currentUser: currentUser, getStores: getStores, getOrders: getOrders,
    getCart: getCart, setCart: setCart,
    escapeHtml: escapeHtml, toast: toast, formatMoney: formatMoney, addNotification: addNotification, announceUpdate: announceUpdate,
    requireUser: requireUser, navigateAccount: navigateAccount,
    whenReady: whenReady, flush: flush, getSupabaseClient: getSupabaseClient
  };
  document.addEventListener("DOMContentLoaded", function () {
    initMobileNav();
    ensureSupportContact();
    initAccountSignOut();
    whenReady().then(function () {
      navigateAccount();
      announceUpdate(
        "checkout-flow-2026-12-11",
        "JOVAN payment preferences",
        "Customers can choose Paystack or contact a vendor about a direct transfer. Paystack is recommended: JOVAN verifies it before recording an order. Direct transfers are arranged outside JOVAN and are not recorded or covered by order support."
      );
      announceUpdate(
        "product-promotions-2026-12-11",
        "JOVAN product & promotion update",
        "Greetings to all JOVAN customers and vendors — vendors can now upload product images and create promotional banners for their storefronts."
      );
    });
    document.addEventListener("jovan:cart", function () { updateCartCount(currentUser()); });
    window.addEventListener("storage", function (event) {
      if (event.key === KEYS.wishlist || event.key === KEYS.cart || event.key === KEYS.session) navigateAccount();
    });
  });
}());
