(function () {
  "use strict";
  const J = window.Jovan, K = J.KEYS;
  const STORE_IMAGE_BUCKET = "jovan-store-images";
  const STORE_PAGE_SIZE = 24;
  let sharedStoreCache = [];
  let sharedStoreLoad = Promise.resolve();
  let sharedStoreLoadPending = true;
  let sharedStoreLoadError = null;
  let sharedStoreSyncError = "";
  let storeRetirementSupported = null;
  let directoryStores = [];
  let directoryHasMore = false;
  let directoryRequest = 0;
  let directoryMetadataSupported = true;
  let directoryTimer = null;
  const STORE_RETIREMENT_SETUP_ERROR = "Store sync and deletion need the updated Supabase policies. Run SUPABASE_PUBLIC_STORES.sql and SUPABASE_STORE_DELETE.sql, then retry.";
  function isMissingDeletedAt(error) {
    return !!(error && /column .*deleted_at does not exist/i.test(error.message || ""));
  }
  function publicStores() {
    const stores = new Map();
    sharedStoreCache.forEach(function (store) {
      const local = J.getStores().find(function (item) { return item.id === store.id && item.ownerId === store.ownerId; });
      stores.set(store.id, local
        ? Object.assign({}, store, {
          bankName: local.bankName,
          accountName: local.accountName,
          accountNumber: local.accountNumber
        })
        : store);
    });
    return Array.from(stores.values()).sort(function (left, right) {
      return new Date(right.updatedAt || right.createdAt || 0).getTime() - new Date(left.updatedAt || left.createdAt || 0).getTime();
    });
  }
  function storeFromRow(row) {
    if (!row || !row.store_id || !row.store_data || typeof row.store_data !== "object" || Array.isArray(row.store_data)) return null;
    return Object.assign({}, row.store_data, {
      id: row.store_id,
      ownerId: row.owner_id,
      published: true,
      createdAt: row.store_data.createdAt || row.created_at,
      updatedAt: row.updated_at || row.store_data.updatedAt,
      storeDataLoaded: true
    });
  }
  function storeFromDirectoryRow(row) {
    if (!row || !row.store_id) return null;
    return {
      id: row.store_id,
      ownerId: row.owner_id,
      name: row.store_name || "",
      category: row.store_category || "Other",
      description: row.store_description || "",
      theme: row.store_theme || "#b66a3d",
      bannerImage: row.banner_image || "",
      logoImage: row.logo_image || "",
      listingCount: Number(row.listing_count) || 0,
      products: [],
      portfolio: [],
      published: true,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }
  function cacheSharedStore(store) {
    const index = sharedStoreCache.findIndex(function (item) { return item.id === store.id; });
    if (index >= 0) sharedStoreCache[index] = store;
    else sharedStoreCache.push(store);
  }
  async function loadPublicStoreById(storeId) {
    const cached = sharedStoreCache.find(function (item) { return item.id === storeId; });
    if (cached && Array.isArray(cached.products) && Array.isArray(cached.portfolio) && (cached.products.length || cached.portfolio.length || cached.storeDataLoaded)) return cached;
    const supabase = await J.getSupabaseClient();
    if (!supabase) throw new Error("The JOVAN store service is not configured.");
    let result = await supabase.from("jovan_public_stores")
      .select("store_id,owner_id,store_data,created_at,updated_at,deleted_at")
      .eq("store_id", storeId)
      .maybeSingle();
    if (result.error && isMissingDeletedAt(result.error)) {
      result = await supabase.from("jovan_public_stores")
        .select("store_id,owner_id,store_data,created_at,updated_at")
        .eq("store_id", storeId)
        .maybeSingle();
    }
    if (result.error) throw result.error;
    if (!result.data || result.data.deleted_at) return null;
    const store = storeFromRow(result.data);
    if (store) {
      store.storeDataLoaded = true;
      cacheSharedStore(store);
    }
    return store;
  }
  async function loadCustomerRelevantStores(user) {
    if (!user || !hasCustomerAccess(user)) return;
    const follows = J.read(K.follows, {})[user.id] || [];
    const wishlist = wishlistItems(user.id).map(function (item) { return item.storeId; });
    const orders = J.getOrders().filter(function (order) { return order.customerId === user.id; }).map(function (order) { return order.storeId; });
    const ids = Array.from(new Set(follows.concat(wishlist, orders).filter(Boolean)));
    const supabase = await J.getSupabaseClient();
    if (!supabase || !ids.length) return;
    for (let offset = 0; offset < ids.length; offset += 100) {
      const batch = ids.slice(offset, offset + 100);
      let result = await supabase.from("jovan_public_stores")
        .select("store_id,owner_id,store_data,created_at,updated_at,deleted_at")
        .in("store_id", batch);
      if (result.error && isMissingDeletedAt(result.error)) {
        result = await supabase.from("jovan_public_stores")
          .select("store_id,owner_id,store_data,created_at,updated_at")
          .in("store_id", batch);
      }
      if (result.error) throw result.error;
      (result.data || []).forEach(function (row) {
        if (row.deleted_at) return;
        const store = storeFromRow(row);
        if (store) cacheSharedStore(store);
      });
    }
  }
  async function queryDirectoryPage(options) {
    const supabase = await J.getSupabaseClient();
    if (!supabase) throw new Error("The JOVAN store service is not configured.");
    const start = options.offset;
    let result;
    if (directoryMetadataSupported) {
      let query = supabase.from("jovan_public_stores")
        .select("store_id,owner_id,store_name,store_category,store_description,store_theme,banner_image,logo_image,listing_count,created_at,updated_at")
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (options.category && options.category !== "all") query = query.eq("store_category", options.category);
      if (options.search) {
        const search = options.search.replace(/[,%()\\]/g, " ").replace(/[_*]/g, " ").trim();
        if (search) query = query.or("store_name.ilike.%" + search + "%,store_description.ilike.%" + search + "%");
      }
      result = await query.range(start, start + options.limit - 1);
      if (result.error && /column .*store_(name|category|description|theme)|column .*listing_count|column .*banner_image|column .*logo_image|column .*deleted_at/i.test(result.error.message || "")) {
        directoryMetadataSupported = false;
        J.toast("Store directory is using compatibility mode. Re-run SUPABASE_PUBLIC_STORES.sql to enable indexed, lightweight listings.", true);
      }
    }
    if (!directoryMetadataSupported) {
      let query = supabase.from("jovan_public_stores")
        .select("store_id,owner_id,store_data,created_at,updated_at")
        .order("created_at", { ascending: false });
      if (options.category && options.category !== "all") query = query.filter("store_data->>category", "eq", options.category);
      result = await query.range(start, start + options.limit - 1);
      let hasMore = !result.error && (result.data || []).length === options.limit;
      if (!result.error && options.search) {
        const term = options.search.toLowerCase();
        result.data = (result.data || []).filter(function (row) {
          const store = storeFromRow(row);
          return store && [store.name, store.description].join(" ").toLowerCase().indexOf(term) >= 0;
        });
      }
      if (result.error) throw result.error;
      const stores = (result.data || []).map(storeFromRow).filter(Boolean);
      stores.forEach(cacheSharedStore);
      return { stores: stores, hasMore: hasMore };
    }
    if (result.error) throw result.error;
    const stores = (result.data || []).map(directoryMetadataSupported ? storeFromDirectoryRow : storeFromRow).filter(Boolean);
    stores.forEach(cacheSharedStore);
    return { stores: stores, hasMore: stores.length === options.limit };
  }
  async function loadDirectoryPage(reset) {
    const grid = document.getElementById("marketplace-store-grid");
    const homeGrid = document.getElementById("market-grid");
    if (!grid && !homeGrid) return;
    const requestId = ++directoryRequest;
    const search = grid ? (document.getElementById("store-search").value || "").trim() : "";
    const category = grid ? document.getElementById("store-category").value : "all";
    const offset = reset ? 0 : directoryStores.length;
    sharedStoreLoadPending = true;
    sharedStoreLoadError = null;
    if (reset) directoryStores = [];
    renderStoreDirectory();
    try {
      const page = await queryDirectoryPage({
        offset: offset,
        limit: grid ? STORE_PAGE_SIZE : 3,
        search: search,
        category: category
      });
      if (requestId !== directoryRequest) return;
      directoryStores = reset ? page.stores : directoryStores.concat(page.stores);
      directoryHasMore = page.hasMore;
      sharedStoreLoadPending = false;
      sharedStoreLoadError = null;
    } catch (error) {
      if (requestId !== directoryRequest) return;
      sharedStoreLoadPending = false;
      sharedStoreLoadError = error;
      console.error("Could not load JOVAN store directory:", error.message);
    }
    renderStoreDirectory();
  }
  function publicStoreData(store) {
    const data = Object.assign({}, store, { published: true });
    delete data.id;
    delete data.ownerId;
    delete data.bankName;
    delete data.accountName;
    delete data.accountNumber;
    delete data.vendorEmail;
    return data;
  }
  async function publishSharedStore(store, supabase) {
    const client = supabase || await J.getSupabaseClient();
    if (!client) throw new Error("Supabase is not configured, so this store cannot be shared across devices.");
    const sessionResult = await client.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    const authenticatedUser = sessionResult.data.session && sessionResult.data.session.user;
    if (!authenticatedUser || authenticatedUser.id !== store.ownerId) {
      throw new Error("Sign in to your Supabase vendor account to publish this store for everyone.");
    }
    if (storeRetirementSupported === false) throw new Error(STORE_RETIREMENT_SETUP_ERROR);
    const existingResult = await client.from("jovan_public_stores")
      .select("owner_id,deleted_at")
      .eq("store_id", store.id)
      .maybeSingle();
    if (existingResult.error) {
      if (isMissingDeletedAt(existingResult.error)) {
        storeRetirementSupported = false;
        throw new Error(STORE_RETIREMENT_SETUP_ERROR);
      }
      throw existingResult.error;
    }
    storeRetirementSupported = true;
    if (existingResult.data && existingResult.data.owner_id !== authenticatedUser.id) {
      throw new Error("This store ID belongs to another vendor and cannot be overwritten.");
    }
    if (existingResult.data && existingResult.data.deleted_at) {
      throw new Error("This store was deleted by its vendor. Create a new store instead of restoring an old browser copy.");
    }
    const publishableStore = await externalizeStoreImages(store, J.currentUser());
    const timestamp = new Date().toISOString();
    const storeRow = {
      store_id: publishableStore.id,
      owner_id: authenticatedUser.id,
      store_data: publicStoreData(publishableStore),
      store_name: String(publishableStore.name || ""),
      store_category: String(publishableStore.category || "Other"),
      store_description: String(publishableStore.description || ""),
      store_theme: safeThemeColor(publishableStore.theme),
      banner_image: String(publishableStore.bannerImage || ""),
      logo_image: String(publishableStore.logoImage || ""),
      listing_count: (publishableStore.products || []).length + (publishableStore.portfolio || []).length,
      created_at: publishableStore.createdAt || timestamp,
      updated_at: timestamp
    };
    let storeResult = await client.from("jovan_public_stores")
      .upsert(storeRow, { onConflict: "store_id" });
    if (storeResult.error && /column .*store_(name|category|description|theme)|column .*listing_count|column .*banner_image|column .*logo_image/i.test(storeResult.error.message || "")) {
      directoryMetadataSupported = false;
      const legacyRow = Object.assign({}, storeRow);
      ["store_name", "store_category", "store_description", "store_theme", "banner_image", "logo_image", "listing_count"].forEach(function (key) { delete legacyRow[key]; });
      storeResult = await client.from("jovan_public_stores")
        .upsert(legacyRow, { onConflict: "store_id" });
      J.toast("Store saved using compatibility mode. Re-run SUPABASE_PUBLIC_STORES.sql to enable indexed directory listings.", true);
    }
    if (storeResult.error) throw storeResult.error;
    const paymentPayload = {
      store_id: publishableStore.id,
      owner_id: authenticatedUser.id,
      bank_name: String(publishableStore.bankName || ""),
      account_name: String(publishableStore.accountName || ""),
      account_number: String(publishableStore.accountNumber || ""),
      vendor_email: String(publishableStore.vendorEmail || (J.currentUser() && J.currentUser().email) || "")
    };
    let paymentResult = await client.from("jovan_store_payment_details").upsert(paymentPayload, { onConflict: "store_id" });
    if (paymentResult.error && /column .*vendor_email does not exist/i.test(paymentResult.error.message || "")) {
      delete paymentPayload.vendor_email;
      paymentResult = await client.from("jovan_store_payment_details").upsert(paymentPayload, { onConflict: "store_id" });
    }
    if (paymentResult.error) {
      console.error("Could not sync private vendor payment details:", paymentResult.error.message);
      J.toast("Your public store synced, but checkout details did not. Check Supabase payment-table access.", true);
    }
    const sharedStore = Object.assign({}, publishableStore);
    delete sharedStore.bankName;
    delete sharedStore.accountName;
    delete sharedStore.accountNumber;
    delete sharedStore.vendorEmail;
    sharedStore.updatedAt = timestamp;
    const existingIndex = sharedStoreCache.findIndex(function (item) { return item.id === sharedStore.id; });
    if (existingIndex >= 0) sharedStoreCache[existingIndex] = sharedStore;
    else sharedStoreCache.push(sharedStore);
    const localStores = J.getStores();
    const localIndex = localStores.findIndex(function (item) {
      return item.id === publishableStore.id && item.ownerId === authenticatedUser.id;
    });
    if (localIndex >= 0) {
      localStores[localIndex] = Object.assign({}, localStores[localIndex], publishableStore, { updatedAt: timestamp });
      if (J.write(K.stores, localStores)) await J.flush();
      else J.toast("Your store is online, but this browser could not update its local copy.", true);
    }
    document.dispatchEvent(new CustomEvent("jovan:stores"));
    return publishableStore;
  }
  async function reconcileVendorSession(authUser, appUser) {
    if (!authUser || !authUser.id || !appUser || !authUser.email || !appUser.email ||
      String(authUser.email).trim().toLowerCase() !== String(appUser.email).trim().toLowerCase()) {
      return appUser;
    }
    const accountId = authUser.id;
    const previousIds = [appUser.authId, appUser.id];
    const localStores = J.getStores();
    const linkedStore = localStores.find(function (store) {
      return previousIds.indexOf(store.ownerId) >= 0 || store.id === appUser.storeId;
    });
    if (!linkedStore && appUser.role !== "vendor") return appUser;
    const profileId = accountId + "-vendor";
    const users = J.read(K.users, []);
    const existingProfile = Array.isArray(users)
      ? users.find(function (item) { return item.id === profileId; })
      : null;
    const profile = Object.assign({}, existingProfile || appUser, {
      id: profileId,
      authId: accountId,
      role: "vendor",
      email: String(authUser.email).toLowerCase(),
      authProvider: "supabase",
      storeId: linkedStore && linkedStore.id || appUser.storeId || profileId + "-store"
    });
    const stores = localStores.map(function (store) {
      return linkedStore && store.id === linkedStore.id
        ? Object.assign({}, store, { ownerId: accountId })
        : store;
    });
    const updatedUsers = (Array.isArray(users) ? users : []).filter(function (item) {
      return item.id !== profileId && (appUser.role === "vendor" ? item.id !== appUser.id : true);
    });
    updatedUsers.push(profile);
    if (!J.write(K.stores, stores) || !J.write(K.users, updatedUsers) || !J.write(K.session, profile)) {
      throw new Error("The Supabase account was verified, but JOVAN could not repair your vendor session.");
    }
    await J.flush();
    return profile;
  }
  async function loadSharedStores() {
    sharedStoreSyncError = "";
    let appUser = J.currentUser();
    let accountId = appUser && (appUser.authId || appUser.id);
    const hasOwnedLocalStore = appUser && J.getStores().some(function (store) {
      return store.ownerId === accountId || store.ownerId === appUser.id || store.id === appUser.storeId;
    });
    if (!appUser || (appUser.role !== "vendor" && !hasOwnedLocalStore)) {
      sharedStoreCache = [];
      storeRetirementSupported = null;
      return;
    }
    const supabase = await J.getSupabaseClient();
    if (!supabase) return;
    const sessionResult = await supabase.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    const authUser = sessionResult.data.session && sessionResult.data.session.user;
    if (authUser && appUser && authUser.email && appUser.email &&
      String(authUser.email).trim().toLowerCase() === String(appUser.email).trim().toLowerCase()) {
      appUser = await reconcileVendorSession(authUser, appUser);
      accountId = appUser.authId || appUser.id;
    }
    const verifiedAppSession = authUser && appUser && authUser.id === (appUser.authId || appUser.id);
    if (!verifiedAppSession) {
      sharedStoreCache = [];
      sharedStoreSyncError = "Sign in to the Supabase account that owns this store to publish or sync it.";
      return;
    }
    const canCheckRetirement = verifiedAppSession;
    let result;
    if (canCheckRetirement) {
      result = await supabase.from("jovan_public_stores")
        .select("store_id,owner_id,store_data,created_at,updated_at,deleted_at")
        .eq("owner_id", authUser.id)
        .order("created_at", { ascending: false });
      if (result.error && isMissingDeletedAt(result.error)) {
        storeRetirementSupported = false;
        J.toast(STORE_RETIREMENT_SETUP_ERROR + " Existing confirmed stores are still shown.", true);
        result = await supabase.from("jovan_public_stores")
          .select("store_id,owner_id,store_data,created_at,updated_at")
          .eq("owner_id", authUser.id)
          .order("created_at", { ascending: false });
      } else if (!result.error) {
        storeRetirementSupported = true;
      }
    } else {
      sharedStoreCache = [];
      return;
    }
    if (result.error) throw result.error;
    const remoteRows = (Array.isArray(result.data) ? result.data.slice() : []).map(function (row) {
      return Object.prototype.hasOwnProperty.call(row, "deleted_at") ? row : Object.assign({}, row, { deleted_at: null });
    });
    const deletedStoreIds = new Set(verifiedAppSession
      ? remoteRows.filter(function (row) {
        return row.owner_id === authUser.id && !!row.deleted_at;
      }).map(function (row) { return row.store_id; })
      : []);
    const remoteStores = remoteRows.filter(function (row) { return !row.deleted_at; }).map(storeFromRow).filter(Boolean);
    sharedStoreCache = remoteStores.slice();
    if (verifiedAppSession) {
      let paymentResult = await supabase.from("jovan_store_payment_details")
        .select("store_id,bank_name,account_name,account_number,vendor_email")
        .eq("owner_id", authUser.id);
      if (paymentResult.error && /column .*vendor_email does not exist/i.test(paymentResult.error.message || "")) {
        paymentResult = await supabase.from("jovan_store_payment_details")
          .select("store_id,bank_name,account_name,account_number")
          .eq("owner_id", authUser.id);
      }
      if (paymentResult.error) {
        console.error("Could not load private vendor payment details:", paymentResult.error.message);
        J.toast("Your store loaded, but checkout details could not sync. Check Supabase payment-table access.", true);
      }
      const paymentDetails = new Map(((paymentResult.data || [])).map(function (item) {
        return [item.store_id, item];
      }));
      remoteStores.forEach(function (store) {
        const payment = paymentDetails.get(store.id);
        if (store.ownerId === authUser.id) {
          const local = J.getStores().find(function (item) { return item.id === store.id && item.ownerId === authUser.id; });
          if (payment) {
            store.bankName = payment.bank_name;
            store.accountName = payment.account_name;
            store.accountNumber = payment.account_number;
            store.vendorEmail = payment.vendor_email || "";
          } else if (local) {
            store.bankName = local.bankName;
            store.accountName = local.accountName;
            store.accountNumber = local.accountNumber;
          }
        }
      });
      const localStores = J.getStores().filter(function (store) {
        return store.ownerId === authUser.id;
      });
      if (deletedStoreIds.size) {
        const storesAfterRetirement = J.getStores().filter(function (store) {
          return store.ownerId !== authUser.id || !deletedStoreIds.has(store.id);
        });
        if (storesAfterRetirement.length !== J.getStores().length) {
          if (!J.write(K.stores, storesAfterRetirement)) {
            throw new Error("A vendor-deleted store was confirmed online, but its stale browser copy could not be removed.");
          }
          await J.flush();
        }
        const users = J.read(K.users, []);
        if (Array.isArray(users)) {
          const updatedUsers = users.map(function (user) {
            return user.id === authUser.id && deletedStoreIds.has(user.storeId)
              ? Object.assign({}, user, { storeId: "" })
              : user;
          });
          if (JSON.stringify(users) !== JSON.stringify(updatedUsers)) {
            if (!J.write(K.users, updatedUsers)) throw new Error("The deleted store was cleared, but its account link could not be updated.");
            await J.flush();
          }
        }
        if (appUser && deletedStoreIds.has(appUser.storeId)) {
          const updatedSession = Object.assign({}, appUser, { storeId: "" });
          if (!J.write(K.session, updatedSession)) throw new Error("The deleted store was cleared, but its account link could not be updated.");
          await J.flush();
        }
      }
      const syncErrors = [];
      if (storeRetirementSupported === false) {
        sharedStoreSyncError = STORE_RETIREMENT_SETUP_ERROR;
      }
      for (let index = 0; storeRetirementSupported !== false && index < localStores.length; index += 1) {
        const localStore = localStores[index];
        if (deletedStoreIds.has(localStore.id)) continue;
        const remoteIndex = remoteStores.findIndex(function (store) {
          return store.id === localStore.id && store.ownerId === authUser.id;
        });
        try {
          if (remoteIndex < 0) {
            const publishedStore = await publishSharedStore(localStore, supabase);
            remoteStores.push(publishedStore);
            continue;
          }
          const localUpdatedAt = Date.parse(localStore.updatedAt || localStore.createdAt || "");
          const remoteUpdatedAt = Date.parse(remoteStores[remoteIndex].updatedAt || remoteStores[remoteIndex].createdAt || "");
          if (Number.isFinite(localUpdatedAt) && localUpdatedAt > remoteUpdatedAt) {
            remoteStores[remoteIndex] = await publishSharedStore(localStore, supabase);
          }
        } catch (error) {
          console.error("Could not sync this vendor store:", error.message);
          syncErrors.push(error.message);
        }
      }
      if (syncErrors.length) {
        sharedStoreSyncError = syncErrors.join(" ");
        J.toast("Your browser-saved store is still available here, but cloud sync needs attention. Retry from your dashboard. " + sharedStoreSyncError, true);
      }
    }
    sharedStoreCache = remoteStores;
    if (verifiedAppSession) {
      const merged = new Map();
      J.getStores().forEach(function (store) { merged.set(store.id, store); });
      remoteStores.filter(function (store) { return store.ownerId === authUser.id; }).forEach(function (store) {
        const local = merged.get(store.id);
        const localUpdatedAt = Date.parse(local && (local.updatedAt || local.createdAt) || "");
        const remoteUpdatedAt = Date.parse(store.updatedAt || store.createdAt || "");
        if (!local || local.ownerId !== store.ownerId || !Number.isFinite(localUpdatedAt) || !Number.isFinite(remoteUpdatedAt) || localUpdatedAt <= remoteUpdatedAt) {
          merged.set(store.id, store);
        }
      });
      const stores = Array.from(merged.values());
      if (JSON.stringify(stores) !== JSON.stringify(J.getStores())) {
        if (!J.write(K.stores, stores)) throw new Error("Public stores loaded, but could not be cached in this browser.");
        await J.flush();
      }
    }
  }
  function reportStoreLoadError(error) {
    sharedStoreLoadPending = false;
    sharedStoreLoadError = error;
    console.error("Could not confirm JOVAN's online stores:", error.message);
    J.toast("JOVAN could not confirm saved online stores. Your browser data was not removed; retry before creating a replacement store.", true);
    document.dispatchEvent(new CustomEvent("jovan:stores"));
    return false;
  }
  J.retryStoreSync = function () {
    sharedStoreLoadPending = true;
    document.dispatchEvent(new CustomEvent("jovan:store-loading"));
    sharedStoreLoad = loadSharedStores().then(function () {
      sharedStoreLoadPending = false;
      sharedStoreLoadError = null;
      document.dispatchEvent(new CustomEvent("jovan:stores"));
      return true;
    }).catch(reportStoreLoadError);
    return sharedStoreLoad;
  };
  J.whenStoresReady = function () { return sharedStoreLoad; };
  window.addEventListener("online", function () {
    if (!J.currentUser()) return;
    J.retryStoreSync().then(function (loaded) {
      if (loaded && document.getElementById("dashboard-content")) renderDashboard();
    });
  });
  function safeThemeColor(color) { return /^#[0-9a-f]{6}$/i.test(color || "") ? color : "#b66a3d"; }
  function normalizeSocialHandle(value, platform) {
    let handle = String(value || "").trim();
    if (/^https?:\/\//i.test(handle)) {
      try {
        const url = new URL(handle);
        const parts = url.pathname.split("/").filter(Boolean);
        if (platform === "instagram" && parts[0]) handle = parts[0];
        if (platform === "snapchat" && parts[0] === "add" && parts[1]) handle = parts[1];
      } catch (_) { return ""; }
    }
    handle = handle.replace(/^@/, "").split(/[/?#]/)[0];
    const pattern = platform === "instagram" ? /^[a-z0-9._]{1,30}$/i : /^[a-z0-9._-]{1,30}$/i;
    return pattern.test(handle) ? handle : "";
  }
  function socialLinksMarkup(store) {
    const instagram = normalizeSocialHandle(store.instagramHandle, "instagram");
    const snapchat = normalizeSocialHandle(store.snapchatHandle, "snapchat");
    if (!instagram && !snapchat) return "";
    const instagramIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"></rect><circle cx="12" cy="12" r="4"></circle><circle cx="17.5" cy="6.5" r="1"></circle></svg>';
    const snapchatIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c-3.2 0-5.3 2.2-5.3 5.6 0 2-.8 3.2-1.8 4.3-.4.4-.7.8-.7 1.3 0 .8.8 1.2 1.7 1.4.8.2 1.3.5 1.3 1.1 0 .8.7 1.2 1.5 1.2.7 0 1.2-.3 1.8-.3.5 0 .9.3 1.5.3s1-.3 1.5-.3c.6 0 1.1.3 1.8.3.8 0 1.5-.4 1.5-1.2 0-.6.5-.9 1.3-1.1.9-.2 1.7-.6 1.7-1.4 0-.5-.3-.9-.7-1.3-1-1.1-1.8-2.3-1.8-4.3C17.3 4.2 15.2 2 12 2Z"></path></svg>';
    return '<div class="store-social-links">' +
      (instagram ? '<a href="https://instagram.com/' + encodeURIComponent(instagram) + '" target="_blank" rel="noopener noreferrer" aria-label="Instagram: @' + J.escapeHtml(instagram) + '">' + instagramIcon + '<span>@' + J.escapeHtml(instagram) + '</span></a>' : "") +
      (snapchat ? '<a href="https://www.snapchat.com/add/' + encodeURIComponent(snapchat) + '" target="_blank" rel="noopener noreferrer" aria-label="Snapchat: ' + J.escapeHtml(snapchat) + '">' + snapchatIcon + '<span>' + J.escapeHtml(snapchat) + '</span></a>' : "") +
      '</div>';
  }
  function createStoreId(ownerId) {
    return String(ownerId) + "-store-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }
  function safeImageUrl(value) {
    const source = String(value || "").trim();
    if (!source) return "";
    if (/^data:image\/(?:png|jpe?g|webp);base64,[a-z0-9+/=]+$/i.test(source)) return source;
    try {
      const url = new URL(source, location.href);
      return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
    } catch (_) { return ""; }
  }
  function optimizeImage(file) {
    return new Promise(function (resolve, reject) {
      const extension = String(file && file.name || "").split(".").pop().toLowerCase();
      const acceptedExtension = ["jpg", "jpeg", "png", "webp", "heic", "heif", "avif", "gif", "bmp"].indexOf(extension) >= 0;
      if (!file || (file.type && file.type.indexOf("image/") !== 0) || (!file.type && !acceptedExtension)) {
        reject(new Error("Choose an image file such as JPG, PNG, WebP, or a photo from your phone."));
        return;
      }
      if (file.size > 25 * 1024 * 1024) {
        reject(new Error("Choose a photo smaller than 25 MB, or reduce its size before uploading."));
        return;
      }
      const objectUrl = URL.createObjectURL(file);
      const image = new Image();
      image.onerror = function () {
        URL.revokeObjectURL(objectUrl);
        const phoneFormat = /heic|heif/i.test((file.type || "") + " " + (file.name || ""));
        reject(new Error(phoneFormat
          ? "This browser could not read the HEIC photo. Export it as JPG and try again."
          : "This browser could not open the selected image. Try a JPG or PNG."));
      };
      image.onload = function () {
        URL.revokeObjectURL(objectUrl);
        let width = image.naturalWidth, height = image.naturalHeight;
        if (!width || !height) { reject(new Error("The selected image has invalid dimensions.")); return; }
        const scale = Math.min(1, 1200 / Math.max(width, height));
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        if (!context) { reject(new Error("Image processing is unavailable in this browser.")); return; }
        let quality = 0.82;
        let attempts = 0;
        function encode() {
          canvas.width = width;
          canvas.height = height;
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, width, height);
          context.drawImage(image, 0, 0, width, height);
          canvas.toBlob(function (blob) {
            if (!blob) { reject(new Error("This browser could not prepare the image. Try a JPG or PNG.")); return; }
            if (blob.size <= 450 * 1024) { resolve(blob); return; }
            attempts += 1;
            if (attempts >= 10 || width <= 320 || height <= 320) {
              reject(new Error("This image is still too large after resizing. Choose a simpler image."));
              return;
            }
            if (quality > 0.5) quality -= 0.12;
            else {
              width = Math.max(320, Math.round(width * 0.8));
              height = Math.max(320, Math.round(height * 0.8));
              quality = 0.78;
            }
            encode();
          }, "image/webp", quality);
        }
        encode();
      };
      image.src = objectUrl;
    });
  }
  function imageBlobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onerror = function () { reject(new Error("The browser could not save the prepared image.")); };
      reader.onload = function () { resolve(String(reader.result || "")); };
      reader.readAsDataURL(blob);
    });
  }
  async function saveStoreImage(blob, user, store, label) {
    const supabase = await J.getSupabaseClient();
    if (supabase) {
      const sessionResult = await supabase.auth.getSession();
      if (sessionResult.error) throw sessionResult.error;
      const authUser = sessionResult.data.session && sessionResult.data.session.user;
      if (authUser) {
        if (!user || authUser.id !== (user.authId || user.id) || authUser.id !== store.ownerId) {
          throw new Error("Sign in to the Supabase account that owns this store before uploading images.");
        }
        const extension = blob.type === "image/webp" ? "webp" : blob.type === "image/png" ? "png" : "jpg";
        const objectPath = authUser.id + "/" + store.id + "/" + label + "-" + Date.now().toString(36) + "." + extension;
        const upload = await supabase.storage.from(STORE_IMAGE_BUCKET).upload(objectPath, blob, {
          cacheControl: "3600",
          contentType: blob.type || "image/jpeg",
          upsert: false
        });
        if (upload.error) {
          console.error("Could not upload the store image:", upload.error.message);
          throw new Error("Image upload failed. Confirm the jovan-store-images bucket is set up by running SUPABASE_PUBLIC_STORES.sql, then try again.");
        }
        const publicUrl = supabase.storage.from(STORE_IMAGE_BUCKET).getPublicUrl(objectPath).data.publicUrl;
        if (!publicUrl) throw new Error("Supabase did not return a public URL for the uploaded image.");
        return publicUrl;
      }
      throw new Error("Sign in to your Supabase vendor account before uploading images.");
    }
    return imageBlobToDataUrl(blob);
  }
  async function externalizeStoreImages(store, user) {
    const updated = Object.assign({}, store);
    for (const field of ["bannerImage", "logoImage"]) {
      const source = updated[field];
      if (typeof source === "string" && source.indexOf("data:image/") === 0) {
        const response = await fetch(source);
        const blob = await response.blob();
        updated[field] = await saveStoreImage(blob, user, store, field);
      }
    }
    if (Array.isArray(updated.portfolio)) {
      updated.portfolio = await Promise.all(updated.portfolio.map(async function (item, index) {
        if (!item || typeof item.image !== "string" || item.image.indexOf("data:image/") !== 0) return item;
        const response = await fetch(item.image);
        const blob = await response.blob();
        return Object.assign({}, item, {
          image: await saveStoreImage(blob, user, store, "portfolio-" + (item.id || index))
        });
      }));
    }
    for (const field of ["products", "promotions"]) {
      if (!Array.isArray(updated[field])) continue;
      updated[field] = await Promise.all(updated[field].map(async function (item, index) {
        if (!item || typeof item.image !== "string" || item.image.indexOf("data:image/") !== 0) return item;
        const response = await fetch(item.image);
        const blob = await response.blob();
        return Object.assign({}, item, {
          image: await saveStoreImage(blob, user, store, field + "-" + (item.id || index))
        });
      }));
    }
    return updated;
  }
  function filePreviewMarkup(id, source, label) {
    const image = safeImageUrl(source);
    return '<img id="' + id + '" class="image-upload-preview' + (image ? "" : " hidden") + '"' + (image ? ' src="' + J.escapeHtml(image) + '"' : "") + ' alt="' + J.escapeHtml(label) + '">';
  }
  function bindFilePreview(input, preview) {
    if (!input || !preview) return;
    input.addEventListener("change", function () {
      const file = input.files && input.files[0];
      if (!file) return;
      if (preview.dataset.previewUrl) URL.revokeObjectURL(preview.dataset.previewUrl);
      preview.dataset.previewUrl = URL.createObjectURL(file);
      preview.src = preview.dataset.previewUrl;
      preview.classList.remove("hidden");
    });
  }
  function storeCardMarkup(store, compact) {
    const listingCount = Number.isFinite(store.listingCount)
      ? store.listingCount
      : (store.products || []).length + (store.portfolio || []).length;
    const url = "marketplace.html?store=" + encodeURIComponent(store.id);
    if (compact) {
      return '<a class="home-store-card" href="' + url + '"><span class="store-category-label">' + J.escapeHtml(store.category || "Independent store") + '</span><div><h3>' + J.escapeHtml(store.name) + '</h3><p>' + J.escapeHtml(store.description || "A new JOVAN store, made by its vendor.") + '</p></div><div class="directory-card-foot"><span>' + listingCount + (listingCount === 1 ? " listing" : " listings") + '</span><strong>Preview store ↗</strong></div></a>';
    }
    const initials = String(store.name || "J").trim().split(/\s+/).slice(0, 2).map(function (part) { return part.charAt(0); }).join("").toUpperCase();
    const banner = safeImageUrl(store.bannerImage);
    const logo = safeImageUrl(store.logoImage);
    const artwork = (banner ? '<img class="directory-card-image" src="' + J.escapeHtml(banner) + '" alt="">' : "") + (logo ? '<img class="directory-card-logo" src="' + J.escapeHtml(logo) + '" alt="">' : '<span class="store-monogram">' + J.escapeHtml(initials) + '</span>');
    return '<a class="directory-card" href="' + url + '" data-store-link="' + J.escapeHtml(store.id) + '"><div class="directory-card-art" style="--store-tone:' + safeThemeColor(store.theme) + '">' + artwork + '<span class="store-category-label">' + J.escapeHtml(store.category || "Independent store") + '</span><span class="store-open-label">↗</span></div><div class="directory-card-copy"><h3>' + J.escapeHtml(store.name) + '</h3><p>' + J.escapeHtml(store.description || "A new JOVAN store, made by its vendor.") + '</p><div class="directory-card-foot"><span>' + listingCount + (listingCount === 1 ? " listing" : " listings") + '</span><strong>View store preview ↗</strong></div></div></a>';
  }
  function renderStoreDirectory() {
    const stores = directoryStores;
    const homeGrid = document.getElementById("market-grid");
    const directoryGrid = document.getElementById("marketplace-store-grid");
    const homeLoading = document.getElementById("market-loading");
    if (homeLoading) homeLoading.classList.toggle("hidden", !sharedStoreLoadPending || stores.length > 0);
    if (homeGrid) {
      homeGrid.innerHTML = stores.slice(0, 3).map(function (store) { return storeCardMarkup(store, true); }).join("");
      const empty = document.getElementById("market-empty");
      if (empty) {
        if (!empty.dataset.defaultMarkup) empty.dataset.defaultMarkup = empty.innerHTML;
        empty.classList.toggle("hidden", stores.length > 0 || sharedStoreLoadPending || !!sharedStoreLoadError);
        if (sharedStoreLoadError && !stores.length) {
          empty.innerHTML = '<strong>We could not confirm the published stores.</strong><span>Retry the connection before assuming no stores are available.</span><button type="button" class="button button-outline" data-retry-home-stores>Retry store check</button>';
          empty.querySelector("[data-retry-home-stores]").addEventListener("click", async function (event) {
            const button = event.currentTarget;
            button.disabled = true;
            await loadDirectoryPage(true);
            button.disabled = !!sharedStoreLoadError;
          });
        } else {
          empty.innerHTML = empty.dataset.defaultMarkup;
        }
      }
    }
    if (!directoryGrid) return;
    const query = (document.getElementById("store-search").value || "").trim().toLowerCase();
    const category = document.getElementById("store-category").value;
    const filtered = stores.filter(function (store) {
      const searchable = [store.name, store.category, store.description].join(" ").toLowerCase();
      return (category === "all" || store.category === category) && (!query || searchable.indexOf(query) >= 0);
    });
    directoryGrid.innerHTML = filtered.map(function (store) { return storeCardMarkup(store, false); }).join("");
    const empty = document.getElementById("marketplace-empty");
    if (empty) empty.classList.toggle("hidden", stores.length > 0 || sharedStoreLoadPending || !!sharedStoreLoadError);
    const noResults = document.getElementById("store-no-results");
    if (noResults) noResults.classList.toggle("hidden", stores.length === 0 || filtered.length > 0 || sharedStoreLoadPending);
    directoryGrid.classList.toggle("hidden", filtered.length === 0 || (sharedStoreLoadPending && !stores.length));
    document.getElementById("store-count").textContent = sharedStoreLoadPending && !stores.length
      ? "CHECKING STORES"
      : sharedStoreLoadError ? "CONNECTION CHECK"
      : stores.length + (stores.length === 1 ? " STORES LOADED" : " STORES LOADED");
    const loadMore = document.getElementById("store-load-more");
    if (loadMore) {
      loadMore.classList.toggle("hidden", !directoryHasMore || !!sharedStoreLoadError);
      loadMore.disabled = sharedStoreLoadPending;
      loadMore.textContent = sharedStoreLoadPending ? "Loading stores…" : "Load more stores";
    }
    const loading = document.getElementById("marketplace-loading");
    if (loading) loading.classList.toggle("hidden", !sharedStoreLoadPending || stores.length > 0);
    const loadError = document.getElementById("marketplace-load-error");
    if (loadError) {
      loadError.classList.toggle("hidden", !sharedStoreLoadError);
      const retryButton = loadError.querySelector("[data-retry-store-list]");
      retryButton.onclick = async function () {
        retryButton.disabled = true;
        await loadDirectoryPage(true);
        retryButton.disabled = !!sharedStoreLoadError;
      };
    }
    directoryGrid.querySelectorAll("[data-store-link]").forEach(function (link) {
      link.addEventListener("click", function (event) {
        event.preventDefault();
        const url = new URL(link.href);
        history.pushState({ storeId: link.dataset.storeLink }, "", url);
        openStoreDetail(link.dataset.storeLink).catch(function (error) {
          console.error("Could not load store preview:", error.message);
          J.toast("Could not load this store preview. Check your connection and try again.", true);
        });
      });
    });
  }
  function safeContactLink(value) {
    return /^https:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(value || "") || /^https:\/\//i.test(value || "");
  }
  async function storePaymentDetails(store) {
    if (store.bankName && store.accountName && store.accountNumber) return store;
    const supabase = await J.getSupabaseClient();
    if (!supabase) return store;
    let result = await supabase.from("jovan_store_payment_details")
      .select("bank_name,account_name,account_number,vendor_email")
      .eq("store_id", store.id)
      .maybeSingle();
    if (result.error && /column .*vendor_email does not exist/i.test(result.error.message || "")) {
      result = await supabase.from("jovan_store_payment_details")
        .select("bank_name,account_name,account_number")
        .eq("store_id", store.id)
        .maybeSingle();
    }
    if (result.error) throw result.error;
    if (!result.data) return store;
    return Object.assign({}, store, {
      bankName: result.data.bank_name,
      accountName: result.data.account_name,
      accountNumber: result.data.account_number,
      vendorEmail: result.data.vendor_email || ""
    });
  }
  function wishlistItems(userId) {
    const all = J.read(K.wishlist, {});
    return all && Array.isArray(all[userId]) ? all[userId] : [];
  }
  function isWishlisted(userId, storeId, itemId) {
    return wishlistItems(userId).some(function (item) { return item.storeId === storeId && item.itemId === itemId; });
  }
  async function toggleWishlist(storeId, itemId) {
    const user = J.currentUser();
    if (!user) { location.href = "auth.html?mode=login&next=" + encodeURIComponent("store.html?store=" + storeId); return; }
    const stored = J.read(K.wishlist, {});
    const all = stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
    const saved = Array.isArray(all[user.id]) ? all[user.id].slice() : [];
    const index = saved.findIndex(function (item) { return item.storeId === storeId && item.itemId === itemId; });
    const removing = index >= 0;
    if (removing) {
      saved.splice(index, 1);
    } else {
      saved.push({ storeId: storeId, itemId: itemId, savedAt: new Date().toISOString() });
    }
    all[user.id] = saved;
    if (!J.write(K.wishlist, all)) return;
    await J.flush();
    J.toast(removing ? "Removed from your wishlist." : "Added to your wishlist.");
    const dialog = document.getElementById("store-dialog");
    if (dialog && dialog.open) openStoreDetail(storeId);
    if (document.getElementById("full-store-root")) renderFullStore();
    if (document.getElementById("dashboard-content")) renderDashboardPanel("wishlist");
  }
  function hasCustomerAccess(user) {
    return user && (user.role === "customer" || user.hasCustomerAccess === true);
  }
  function aiStorefrontMarkup(store) {
    const design = store.siteDesign;
    if (design && typeof design === "object") {
      const sections = Array.isArray(design.sections) ? design.sections.slice(0, 3) : [];
      const cards = sections.map(function (item, index) {
        const section = item && typeof item === "object" ? item : {};
        return '<article><span>0' + (index + 1) + '</span><h4>' + J.escapeHtml(section.title || "Discover") + '</h4><p>' + J.escapeHtml(section.description || "") + '</p></article>';
      }).join("");
      return '<section class="store-detail-section public-ai-storefront" style="--storefront-accent:' + safeThemeColor(design.theme) + '"><div class="public-ai-storefront-heading"><span class="eyebrow">' + J.escapeHtml(design.tagline || "Made with intention") + '</span><h3>' + J.escapeHtml(design.title || store.siteTitle || store.name) + '</h3><p>' + J.escapeHtml(design.description || store.siteDescription || "") + '</p></div><div class="public-ai-storefront-grid">' + cards + '</div></section>';
    }
    return typeof store.siteConcept === "string" && store.siteConcept
      ? '<section class="store-detail-section ai-storefront-section"><h3>' + J.escapeHtml(store.siteTitle || "AI-built storefront") + '</h3><iframe class="public-storefront-frame" title="' + J.escapeHtml(store.siteTitle || store.name + " storefront") + '" sandbox="" loading="lazy" srcdoc="' + J.escapeHtml(store.siteConcept) + '"></iframe></section>'
      : "";
  }
  function promotionMarkup(store) {
    const promotions = Array.isArray(store.promotions)
      ? store.promotions.filter(function (promo) { return promo && promo.active !== false; }).slice(0, 3)
      : [];
    if (!promotions.length) return "";
    return '<section class="store-promotion-section" aria-label="Store promotions">' + promotions.map(function (promo) {
      const image = safeImageUrl(promo.image);
      const link = safeContactLink(promo.link) ? J.escapeHtml(promo.link) : "";
      const content = '<div class="store-promotion-copy"><span class="eyebrow">' + J.escapeHtml(promo.kicker || "JOVAN PROMOTION") + '</span><h3>' + J.escapeHtml(promo.title || "A new offer") + '</h3><p>' + J.escapeHtml(promo.description || "") + '</p>' + (link ? '<a class="button button-light" href="' + link + '" target="_blank" rel="noopener noreferrer">Explore offer <span>↗</span></a>' : "") + '</div>';
      return '<article class="store-promotion-card" style="--store-tone:' + safeThemeColor(store.theme) + '">' + (image ? '<img src="' + J.escapeHtml(image) + '" alt="' + J.escapeHtml(promo.title || "Store promotion") + '">' : "") + content + '</article>';
    }).join("") + '</section>';
  }
  function storeDetailMarkup(store) {
    const products = store.products || [];
    const portfolio = store.portfolio || [];
    const user = J.currentUser();
    const productRows = products.length ? products.map(function (product) {
      const service = product.kind === "service";
      const soldOut = !service && product.stock === 0;
      const saved = user && isWishlisted(user.id, store.id, product.id);
      const image = safeImageUrl(product.image);
      return '<div class="store-product-row">' + (image ? '<img class="store-product-image" src="' + J.escapeHtml(image) + '" alt="' + J.escapeHtml(product.name) + '">' : "") + '<span><strong>' + J.escapeHtml(product.name) + '</strong><small>' + (service ? "Bespoke service · " : "Product · ") + J.formatMoney(product.price, product.currency) + (product.stock == null ? "" : " · " + product.stock + " available") + '</small></span><div class="store-product-actions"><button class="wishlist-item" type="button" data-wishlist="' + J.escapeHtml(store.id) + '" data-item="' + J.escapeHtml(product.id) + '" aria-pressed="' + Boolean(saved) + '">' + (saved ? "♥ Saved" : "♡ Save") + '</button><button class="button button-primary" data-action="' + (service ? "service" : "product") + '" data-store="' + J.escapeHtml(store.id) + '" data-product="' + J.escapeHtml(product.id) + '"' + (soldOut ? " disabled" : "") + '>' + (soldOut ? "Sold out" : service ? "Request a quote" : "Add to cart") + '</button></div></div>';
    }).join("") : '<div class="store-detail-empty">This store is just getting started. Check back soon for its first listings.</div>';
    const portfolioRows = portfolio.length ? portfolio.map(function (piece) {
      const saved = user && isWishlisted(user.id, store.id, piece.id);
      const image = safeImageUrl(piece.image);
      return '<article class="store-portfolio-row">' + (image ? '<img class="store-portfolio-image" src="' + J.escapeHtml(image) + '" alt="' + J.escapeHtml(piece.title) + '">' : "") + '<span><strong>' + J.escapeHtml(piece.title) + '</strong><small>' + J.escapeHtml(piece.description) + '</small></span><div class="store-product-actions"><button class="wishlist-item" type="button" data-wishlist="' + J.escapeHtml(store.id) + '" data-item="' + J.escapeHtml(piece.id) + '" aria-pressed="' + Boolean(saved) + '">' + (saved ? "♥ Saved" : "♡ Save") + '</button><button class="button button-outline" data-action="service" data-store="' + J.escapeHtml(store.id) + '" data-product="' + J.escapeHtml(piece.id) + '">Request a quote</button></div></article>';
    }).join("") : "";
    const contact = safeContactLink(store.contact) ? '<a class="button button-outline" href="' + J.escapeHtml(store.contact) + '" target="_blank" rel="noopener noreferrer">Contact the store ↗</a>' : "";
    const socialLinks = socialLinksMarkup(store);
    const banner = safeImageUrl(store.bannerImage), logo = safeImageUrl(store.logoImage);
    const broadcasts = J.read(K.broadcasts, []).filter(function (item) { return item.storeId === store.id && item.published !== false; });
    const bannerMarkup = banner ? '<img class="store-detail-banner" src="' + J.escapeHtml(banner) + '" alt="">' : "";
    const logoMarkup = logo ? '<img class="store-detail-logo" src="' + J.escapeHtml(logo) + '" alt="' + J.escapeHtml(store.name) + ' logo">' : "";
    const broadcastMarkup = broadcasts.length ? '<section class="store-detail-section"><h3>Latest from the store</h3>' + broadcasts.slice(0, 5).map(function (item) { return '<article class="store-broadcast"><strong>' + J.escapeHtml(item.title) + '</strong><p>' + J.escapeHtml(item.message) + '</p></article>'; }).join("") + '</section>' : "";
    return '<div class="store-detail-hero" style="--store-tone:' + safeThemeColor(store.theme) + '">' + bannerMarkup + '<div class="store-detail-hero-copy">' + logoMarkup + '<span class="eyebrow">' + J.escapeHtml(store.category || "Independent store") + ' · JOVAN VENDOR</span><h2>' + J.escapeHtml(store.name) + '</h2></div></div><div class="store-detail-content"><div class="store-detail-intro"><p>' + J.escapeHtml(store.description || "A new independent business on JOVAN.") + '</p><div class="store-detail-actions"><button class="button button-dark" data-follow="' + J.escapeHtml(store.id) + '">♡ Follow store</button>' + contact + '</div>' + socialLinks + '</div>' + promotionMarkup(store) + aiStorefrontMarkup(store) + '<section class="store-detail-section"><h3>What they make &amp; sell</h3>' + productRows + '</section>' + (portfolioRows ? '<section class="store-detail-section"><h3>Selected work</h3><div class="store-portfolio-grid">' + portfolioRows + '</div></section>' : "") + broadcastMarkup + (store.policies ? '<section class="store-detail-section"><h3>Good to know</h3><div class="store-policy">' + J.escapeHtml(store.policies) + '</div></section>' : "") + '</div>';
  }
  function storePreviewMarkup(store) {
    const products = (store.products || []).slice(0, 3);
    const work = (store.portfolio || []).slice(0, 2);
    const banner = safeImageUrl(store.bannerImage), logo = safeImageUrl(store.logoImage);
    const listingPreview = products.map(function (item) {
      const image = safeImageUrl(item.image);
      return '<div class="store-preview-listing">' + (image ? '<img src="' + J.escapeHtml(image) + '" alt="' + J.escapeHtml(item.name) + '">' : "") + '<span><strong>' + J.escapeHtml(item.name) + '</strong><small>' + J.formatMoney(item.price, item.currency) + (item.kind === "service" ? ' · Bespoke service' : '') + '</small></span></div>';
    }).join("");
    const workPreview = work.map(function (item) {
      const image = safeImageUrl(item.image);
      return '<article class="store-preview-work">' + (image ? '<img src="' + J.escapeHtml(image) + '" alt="' + J.escapeHtml(item.title) + '">' : "") + '<strong>' + J.escapeHtml(item.title) + '</strong></article>';
    }).join("");
    const artwork = (banner ? '<img class="store-detail-banner" src="' + J.escapeHtml(banner) + '" alt="">' : "") + (logo ? '<img class="store-detail-logo" src="' + J.escapeHtml(logo) + '" alt="' + J.escapeHtml(store.name) + ' logo">' : "");
    return '<div class="store-preview"><div class="store-detail-hero" style="--store-tone:' + safeThemeColor(store.theme) + '">' + artwork + '<div class="store-detail-hero-copy"><span class="eyebrow">' + J.escapeHtml(store.category || "Independent store") + ' · STORE PREVIEW</span><h2>' + J.escapeHtml(store.name) + '</h2></div></div><div class="store-detail-content"><p class="store-preview-description">' + J.escapeHtml(store.description || "A new independent business on JOVAN.") + '</p>' + socialLinksMarkup(store) + promotionMarkup(store) + (listingPreview ? '<section class="store-detail-section"><h3>A few things you will find</h3><div class="store-preview-list">' + listingPreview + '</div></section>' : "") + (workPreview ? '<section class="store-detail-section"><h3>Selected work</h3><div class="store-preview-work-grid">' + workPreview + '</div></section>' : "") + '<a class="button button-primary store-enter-button" href="store.html?store=' + encodeURIComponent(store.id) + '">Step inside <span>↗</span></a></div></div>';
  }
  function bindStoreInteractions(root) {
    root.querySelectorAll("[data-action]").forEach(function (button) { button.addEventListener("click", function () { handleMarketAction(button); }); });
    root.querySelectorAll("[data-follow]").forEach(function (button) { button.addEventListener("click", function () { followStore(button.dataset.follow); }); });
    root.querySelectorAll("[data-wishlist]").forEach(function (button) { button.addEventListener("click", function () { toggleWishlist(button.dataset.wishlist, button.dataset.item); }); });
  }
  async function renderFullStore() {
    const root = document.getElementById("full-store-root");
    if (!root) return;
    const storeId = new URLSearchParams(location.search).get("store");
    let store = publicStores().find(function (item) { return item.id === storeId; });
    if (store && !store.storeDataLoaded) store = null;
    if (!store && storeId) {
      root.innerHTML = '<div class="directory-empty store-directory-loading" role="status"><p>Loading this JOVAN store…</p></div>';
      try {
        store = await loadPublicStoreById(storeId);
      } catch (error) {
        sharedStoreLoadError = error;
        console.error("Could not load JOVAN store:", error.message);
        root.innerHTML = '<div class="directory-empty store-load-error" role="status"><h2>We could not confirm this store.</h2><p>The connection failed, so JOVAN cannot tell whether this store is still available. Try again before treating it as removed.</p><button type="button" class="button button-outline" data-retry-store-list>Retry connection</button><a class="button button-primary" href="marketplace.html">Back to the marketplace <span>↗</span></a></div>';
        root.querySelector("[data-retry-store-list]").addEventListener("click", function () { renderFullStore(); });
        return;
      }
    }
    if (!store) {
      root.innerHTML = '<div class="directory-empty"><h2>Store not found</h2><p>This store may have been unpublished or the link may be incorrect.</p><a class="button button-primary" href="marketplace.html">Back to the marketplace <span>↗</span></a></div>';
      return;
    }
    document.title = store.name + " | JOVAN";
    const description = String(store.description || "Explore an independent JOVAN storefront.").trim().slice(0, 160);
    const descriptionMeta = document.querySelector('meta[name="description"]');
    const ogTitle = document.querySelector('meta[property="og:title"]');
    const ogDescription = document.querySelector('meta[property="og:description"]');
    const ogUrl = document.querySelector('meta[property="og:url"]');
    if (descriptionMeta) descriptionMeta.content = description;
    if (ogTitle) ogTitle.content = store.name + " | JOVAN";
    if (ogDescription) ogDescription.content = description;
    if (ogUrl) ogUrl.content = location.href;
    root.innerHTML = '<a class="store-back-link" href="marketplace.html">← Back to the marketplace</a>' + storeDetailMarkup(store);
    bindStoreInteractions(root);
  }
  async function openStoreDetail(storeId) {
    const dialog = document.getElementById("store-dialog");
    const content = document.getElementById("store-detail-content");
    if (!dialog || !content) return;
    let store = publicStores().find(function (item) { return item.id === storeId; });
    if (!store || !store.storeDataLoaded) store = await loadPublicStoreById(storeId);
    if (!store) {
      J.toast(sharedStoreLoadError ? "JOVAN could not confirm this store because the connection failed." : "That store is no longer available.", true);
      return;
    }
    content.innerHTML = storePreviewMarkup(store);
    if (!dialog.open) dialog.showModal();
  }
  function closeStoreDetail() {
    const dialog = document.getElementById("store-dialog");
    if (dialog && dialog.open) dialog.close();
    if (location.pathname.toLowerCase().endsWith("marketplace.html") && location.search) history.replaceState(null, "", "marketplace.html");
  }
  async function followStore(storeId) {
    const user = J.currentUser(); if (!user) { location.href = "auth.html?mode=login&next=" + encodeURIComponent("store.html?store=" + storeId); return; }
    if (!hasCustomerAccess(user)) { J.toast("Following stores is available from a customer profile.", true); return; }
    const follows = J.read(K.follows, {}), ids = follows[user.id] || [];
    if (ids.indexOf(storeId) >= 0) { J.toast("You’re already following this store."); return; }
    ids.push(storeId); follows[user.id] = ids;
    if (!J.write(K.follows, follows) || !J.write(K.session, user)) return;
    await J.flush();
    J.toast("You’re following this store.");
    if (document.getElementById("full-store-root")) renderFullStore();
  }
  async function handleMarketAction(button) {
    const user = J.currentUser();
    if (!user) { location.href = "auth.html?mode=login&next=" + encodeURIComponent("store.html?store=" + button.dataset.store); return; }
    if (!hasCustomerAccess(user)) { J.toast("Sign in with a customer account to place an order.", true); return; }
    const store = publicStores().find(function (item) { return item.id === button.dataset.store; });
    if (button.dataset.action === "follow") { followStore(button.dataset.store); return; }
    if (!store) { J.toast("This store is no longer available.", true); return; }
    const product = (store.products || []).find(function (item) { return item.id === button.dataset.product; }) || (store.portfolio || []).filter(function (piece) { return piece.id === button.dataset.product; }).map(function (piece) { return { id: piece.id, name: piece.title, price: 0, kind: "service", currency: "NGN" }; })[0];
    if (!product) { J.toast("This item is no longer available.", true); return; }
    if (product.kind === "service") {
      const brief = window.prompt("Tell " + store.name + " a little about the bespoke work you have in mind:");
      if (brief === null) return;
      const inquiries = J.read(K.inquiries, []);
      const inquiry = { id: "q-" + Date.now().toString(36), storeId: store.id, vendorId: store.ownerId, customerId: user.id, customerName: user.name, customerPhone: user.phone, serviceName: product.name, brief: brief.trim(), createdAt: new Date().toISOString() };
      if (!J.write(K.inquiries, [inquiry].concat(inquiries))) return;
      J.addNotification(store.ownerId, "New bespoke inquiry", user.name + " asked about " + product.name + ".", "inquiry", { id: inquiry.id });
      await J.flush();
      J.toast("Your inquiry was sent to " + store.name + ".");
      if (store.contact && /^https:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(store.contact)) window.open(store.contact, "_blank", "noopener");
      if (document.getElementById("full-store-root")) renderFullStore(); else closeStoreDetail();
      return;
    }
    if (button.dataset.action === "product") {
      const cart = J.getCart(user);
      const currentVendor = cart[0] && cart[0].vendorId;
      if (cart.length && currentVendor !== store.ownerId) {
        J.toast("Sorry, please complete payment with " + (cart[0].storeName || "your current vendor") + " before adding products from another vendor. Thank you for your cooperation.", true);
        return;
      }
      const existing = cart.find(function (item) {
        return item.storeId === store.id && item.productId === product.id;
      });
      if (existing) {
        existing.quantity = Math.min(99, (Number(existing.quantity) || 1) + 1);
      } else {
        cart.push({
          storeId: store.id,
          vendorId: store.ownerId,
          storeName: store.name,
          productId: product.id,
          name: product.name,
          price: Number(product.price) || 0,
          currency: product.currency || "NGN",
          quantity: 1
        });
      }
      if (!J.setCart(cart, user)) return;
      J.toast(product.name + " added to your cart.");
      return;
    }
    let checkoutStore = store;
    try { checkoutStore = await storePaymentDetails(store); }
    catch (error) {
      console.error("Could not load vendor payment details:", error.message);
      J.toast("Could not load the vendor's payment details. Sign in and try again.", true);
      return;
    }
    const accountNumber = String(checkoutStore.accountNumber || "").replace(/\D/g, "");
    const bankName = String(checkoutStore.bankName || "").trim();
    const accountName = String(checkoutStore.accountName || "").trim();
    if (!accountNumber || !bankName || !accountName) {
      J.toast("This vendor has not added complete bank transfer details yet. Contact the store before ordering.", true);
      return;
    }
    const delivery = window.prompt("Confirm your delivery location:", user.delivery || "");
    if (delivery === null) return;
    const deliveryLocation = delivery.trim();
    if (!deliveryLocation) {
      J.toast("Enter a delivery location to place this order.", true);
      return;
    }
    if (deliveryLocation !== String(user.delivery || "")) {
      user.delivery = deliveryLocation;
      const users = J.read(K.users, []).map(function (item) { return item.id === user.id ? Object.assign({}, item, { delivery: deliveryLocation }) : item; });
      if (!J.write(K.users, users) || !J.write(K.session, user)) return;
    }
    const order = {
      id: "o-" + Date.now().toString(36),
      storeId: store.id,
      vendorId: store.ownerId,
      customerId: user.id,
      customerName: user.name,
      customerPhone: user.phone,
      delivery: deliveryLocation,
      itemId: product.id,
      itemName: product.name,
      quantity: 1,
      total: Number(product.price) || 0,
      currency: product.currency || "NGN",
      paymentStatus: "Awaiting bank transfer",
      vendorBankName: bankName,
      vendorAccountName: accountName,
      vendorAccountNumber: accountNumber,
      status: "Pending",
      createdAt: new Date().toISOString()
    };
    const supabase = await J.getSupabaseClient();
    if (supabase) {
      const customerDetail = [
        "Name: " + user.name,
        "Phone: " + user.phone,
        "Address: " + String(user.delivery || "")
      ].join("\n");
      const result = await supabase.from("orders").insert({
        "customer detail": customerDetail,
        delivery_address: deliveryLocation,
        status: order.status
      });
      if (result.error) {
        console.error("Could not save order to Supabase:", result.error.message);
        J.toast("Order was not placed because Supabase could not save it: " + result.error.message, true);
        return;
      }
    }
    const orders = J.getOrders(); orders.unshift(order); if (!J.write(K.orders, orders)) return;
    J.addNotification(store.ownerId, "New customer order received!", user.name + " ordered " + product.name + ".", "order", { id: order.id });
    J.addNotification(user.id, "Order placed", "Your order for " + product.name + " is with " + store.name + ".", "order", { id: order.id });
    await J.flush();
    window.alert(
      "Order placed. Pay the vendor directly by bank transfer:\n\n" +
      "Amount: " + J.formatMoney(order.total, order.currency) + "\n" +
      "Bank: " + bankName + "\n" +
      "Account name: " + accountName + "\n" +
      "Account number: " + accountNumber + "\n" +
      "Order reference: " + order.id + "\n\n" +
      "JOVAN does not verify bank transfers. Confirm payment directly with the vendor before they fulfill your order."
    );
    J.toast("Order placed! The vendor will be in touch.");
    if (document.getElementById("full-store-root")) renderFullStore(); else closeStoreDetail();
  }
  function renderDashboard() {
    const content = document.getElementById("dashboard-content"); if (!content) return;
    const user = J.requireUser(); if (!user) return;
    document.getElementById("dashboard-name").textContent = user.name.split(/\s+/)[0];
    document.getElementById("dashboard-subtitle").textContent = user.role === "vendor" ? "Your business and community, all in one place." : "Your finds, orders, and favorite makers.";
    const eyebrow = document.getElementById("dashboard-eyebrow");
    if (eyebrow) eyebrow.textContent = user.role === "vendor" ? "YOUR VENDOR WORKSPACE" : "YOUR CUSTOMER SPACE";
    const primaryAction = document.getElementById("dashboard-primary-action");
    if (primaryAction) {
      primaryAction.href = user.role === "vendor" ? "ai-studio.html" : "marketplace.html";
      primaryAction.innerHTML = user.role === "vendor"
        ? 'Build with AI <span aria-hidden="true">↗</span>'
        : 'Explore the marketplace <span aria-hidden="true">↗</span>';
    }
    const logout = document.getElementById("logout-button");
    if (logout) logout.onclick = async function () {
      localStorage.removeItem(K.session);
      try {
        const supabase = await J.getSupabaseClient();
        if (supabase) {
          const result = await supabase.auth.signOut({ scope: "local" });
          if (result.error) {
            console.error("Could not end the Supabase session:", result.error.message);
            J.toast("Your JOVAN session ended, but Supabase could not sign out completely.", true);
          }
        }
      } catch (error) {
        console.error("Could not end the Supabase session:", error);
        J.toast("Your JOVAN session ended, but Supabase sign-out failed.", true);
      }
      location.href = "how-it-works.html";
    };
    if ((user.role === "customer" || user.role === "vendor") && new URLSearchParams(location.search).get("mode") === "vendor-setup") {
      renderVendorSetup(user);
      return;
    }
    const vendor = user.role === "vendor";
    const groups = vendor
      ? [
        { label: "Store", items: [
          ["overview", "Overview", "Your store status and next moves"],
          ["store", "Store builder", "Profile, artwork, and checkout details"],
          ["catalog", "Products & services", "Manage your catalog"],
          ["promotions", "Promotions", "Create promotional banners"],
          ["portfolio", "Portfolio", "Show selected work"]
        ]},
        { label: "Business", items: [
          ["orders", "Orders", "Review and update customer orders"],
          ["inquiries", "Inquiries", "Read bespoke quote requests"],
          ["broadcasts", "Broadcasts", "Share updates with followers"],
          ["earnings", "Earnings & plan", "Sales, value delivered, and plan status"]
        ]},
        { label: "Account", items: [
          ["wishlist", "Wishlist", "Saved products and work"]
        ]}
      ]
      : [
        { label: "Shopping", items: [
          ["overview", "Overview", "Your finds and recent activity"],
          ["orders", "My orders", "Track purchases and order updates"],
          ["wishlist", "Wishlist", "Saved products and work"],
          ["following", "Following", "Stores you want to hear from"]
        ]},
        { label: "Account", items: [
          ["profile", "My profile", "Contact and delivery preferences"]
        ]}
      ];
    if (vendor && user.hasCustomerAccess) {
      groups[groups.length - 1].items.push(
        ["my-orders", "My purchases", "Orders you placed as a customer"],
        ["profile", "My profile", "Contact and delivery preferences"],
        ["following", "Following", "Stores you want to hear from"]
      );
    }
    const tabs = groups.reduce(function (all, group) { return all.concat(group.items); }, []);
    const tabsRoot = document.getElementById("dashboard-tabs");
    const settingsToggle = document.getElementById("dashboard-settings-toggle");
    if (settingsToggle) settingsToggle.classList.remove("hidden");
    if (settingsToggle) {
      settingsToggle.onclick = function () {
        const open = tabsRoot.classList.toggle("is-open");
        settingsToggle.setAttribute("aria-expanded", String(open));
      };
    }
    tabsRoot.setAttribute("aria-label", vendor ? "Vendor workspace settings" : "Customer workspace settings");
    let settingIndex = 0;
    tabsRoot.innerHTML = '<div class="dashboard-settings-heading"><span class="eyebrow">WORKSPACE SETTINGS</span><h2>Choose a section</h2><p>Open the area you want to manage.</p></div>' + groups.map(function (group) {
      const items = group.items.map(function (tab) {
        settingIndex += 1;
        const active = tab[0] === "overview";
        return '<button type="button" class="settings-nav-button' + (active ? " active" : "") + '" id="dashboard-tab-' + tab[0] + '" data-dash="' + tab[0] + '" aria-current="' + (active ? "page" : "false") + '"><span class="settings-nav-index">' + String(settingIndex).padStart(2, "0") + '</span><span class="settings-nav-copy"><strong>' + tab[1] + '</strong><small>' + tab[2] + '</small></span><span class="settings-nav-arrow" aria-hidden="true">↗</span></button>';
      }).join("");
      return '<section class="settings-nav-group" aria-labelledby="settings-group-' + group.label.toLowerCase() + '"><h3 id="settings-group-' + group.label.toLowerCase() + '">' + group.label + '</h3>' + items + '</section>';
    }).join("");
    const dashboardContent = document.getElementById("dashboard-content");
    dashboardContent.setAttribute("role", "region");
    dashboardContent.setAttribute("aria-live", "polite");
    function activateTab(tabName, updateHistory) {
      const activeTab = tabsRoot.querySelector('[data-dash="' + tabName + '"]');
      if (!activeTab) return;
      tabsRoot.querySelectorAll(".settings-nav-button").forEach(function (button) {
        const selected = button === activeTab;
        button.classList.toggle("active", selected);
        button.setAttribute("aria-current", selected ? "page" : "false");
      });
      dashboardContent.setAttribute("aria-labelledby", activeTab.id);
      renderDashboardPanel(tabName);
      if (settingsToggle) {
        tabsRoot.classList.remove("is-open");
        settingsToggle.setAttribute("aria-expanded", "false");
      }
      if (updateHistory) {
        const nextUrl = new URL(location.href);
        nextUrl.searchParams.set("tab", tabName);
        history.pushState({ dashboardTab: tabName }, "", nextUrl.pathname + nextUrl.search + nextUrl.hash);
      }
    }
    tabsRoot.querySelectorAll("[data-dash]").forEach(function (button) {
      button.addEventListener("click", function () { activateTab(button.dataset.dash, true); });
    });
    window.addEventListener("popstate", function () {
      activateTab(new URLSearchParams(location.search).get("tab") || "overview", false);
    });
    const initialTab = new URLSearchParams(location.search).get("tab");
    activateTab(initialTab && tabsRoot.querySelector('[data-dash="' + initialTab + '"]') ? initialTab : "overview", false);
  }
  function renderVendorSetup(user) {
    const tabs = document.getElementById("dashboard-tabs");
    tabs.innerHTML = "";
    const settingsToggle = document.getElementById("dashboard-settings-toggle");
    if (settingsToggle) settingsToggle.classList.add("hidden");
    document.getElementById("dashboard-eyebrow").textContent = "OPEN YOUR JOVAN STORE";
    document.getElementById("dashboard-subtitle").textContent = "Add your business details to create a public store while keeping your customer profile and purchase history.";
    const root = document.getElementById("dashboard-content");
    root.innerHTML = '<div class="panel-title-row"><div><h2>Create your vendor account</h2><p>Use the same email for a separate JOVAN vendor profile. It will use your existing secure login while keeping your customer profile separate.</p></div></div><form id="vendor-setup-form" class="dashboard-form"><div class="form-grid"><label>Business / store name<input name="name" required maxlength="70" placeholder="The name customers know"></label><label>Category<select name="category" required><option value="">Choose a category</option><option>Fashion</option><option>Food &amp; Pastries</option><option>Tech</option><option>Graphic/Web Design</option><option>Beauty</option><option>Home &amp; Living</option><option>Other</option></select></label><label>Contact link (optional)<input name="contact" type="url" placeholder="https://wa.me/234…"></label><label>Brand color<input name="theme" type="color" value="#b66a3d"></label><label>Instagram handle<div class="social-field"><span aria-hidden="true">◎</span><input name="instagramHandle" maxlength="30" placeholder="@yourhandle"></div></label><label>Snapchat handle<div class="social-field"><span aria-hidden="true">◉</span><input name="snapchatHandle" maxlength="30" placeholder="yourhandle"></div></label></div><label>What do you make or sell?<textarea name="description" rows="3" required maxlength="500" placeholder="Tell customers what makes your business special."></textarea></label><button class="button button-primary">Create my vendor account <span>↗</span></button></form>';
    document.getElementById("vendor-setup-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      const form = event.currentTarget;
      const submitButton = form.querySelector('button');
      if (!submitButton) return;
      if (submitButton.disabled) return;
      submitButton.disabled = true;
      try {
        const existing = J.getStores().find(function (store) { return store.ownerId === user.id; });
        const vendorProfileId = user.id + "-vendor";
        const users = J.read(K.users, []);
        const existingVendorProfile = Array.isArray(users) ? users.find(function (item) { return item.id === vendorProfileId; }) : null;
        if (existing) {
          const profile = existingVendorProfile || {
            id: vendorProfileId,
            authId: user.id,
            name: String(user.name || "JOVAN vendor"),
            email: String(user.email || ""),
            phone: String(user.phone || ""),
            role: "vendor",
            hasCustomerAccess: true,
            businessName: existing.name,
            category: existing.category,
            storeId: existing.id,
            authProvider: "supabase",
            createdAt: new Date().toISOString()
          };
          if (!existingVendorProfile) {
            const updatedUsers = Array.isArray(users) ? users.filter(function (item) { return item.id !== vendorProfileId; }).concat([profile]) : [profile];
            if (!J.write(K.users, updatedUsers)) throw new Error("Could not create your vendor profile.");
          }
          if (!J.write(K.session, profile)) throw new Error("Could not switch to your vendor account.");
          await J.flush();
          location.href = "dashboard.html";
          return;
        }
        const data = new FormData(form);
        const instagramHandle = normalizeSocialHandle(data.get("instagramHandle"), "instagram");
        const snapchatHandle = normalizeSocialHandle(data.get("snapchatHandle"), "snapchat");
        if (String(data.get("instagramHandle") || "").trim() && !instagramHandle) {
          J.toast("Enter a valid Instagram handle or profile URL.", true);
          return;
        }
        if (String(data.get("snapchatHandle") || "").trim() && !snapchatHandle) {
          J.toast("Enter a valid Snapchat handle or profile URL.", true);
          return;
        }
        const store = {
          id: createStoreId(user.id),
          ownerId: user.id,
          name: String(data.get("name")).trim(),
          category: String(data.get("category")),
          description: String(data.get("description")).trim(),
          contact: String(data.get("contact")).trim(),
          theme: String(data.get("theme")),
          instagramHandle: instagramHandle,
          snapchatHandle: snapchatHandle,
          policies: "",
          products: [],
          portfolio: [],
          published: true,
          createdAt: new Date().toISOString()
        };
        const stores = J.getStores();
        if (!J.write(K.stores, stores.concat([store]))) {
          J.toast("This browser could not save your store draft. Nothing was published.", true);
          return;
        }
        const vendorProfile = {
          id: vendorProfileId,
          authId: user.id,
          name: String(user.name || "JOVAN vendor"),
          email: String(user.email || ""),
          phone: String(user.phone || ""),
          role: "vendor",
          hasCustomerAccess: true,
          businessName: store.name,
          category: store.category,
          storeId: store.id,
          authProvider: "supabase",
          createdAt: new Date().toISOString()
        };
        const updatedUsers = Array.isArray(users) ? users.filter(function (item) { return item.id !== vendorProfileId; }).concat([vendorProfile]) : [vendorProfile];
        if (!J.write(K.users, updatedUsers)) {
          J.write(K.stores, stores);
          J.toast("Could not update your account. Your store was not activated.", true);
          return;
        }
        if (!J.write(K.session, vendorProfile)) {
          J.toast("Could not update your account session. Your store draft remains saved in this browser.", true);
          return;
        }
        await J.flush();
        await publishSharedStore(store);
      }
      catch (error) {
        console.error("Could not publish the new vendor store:", error.message);
        if (/sign in/i.test(error.message)) {
          J.toast("Your vendor draft is saved. Log in with your existing email to publish it online.", true);
          location.href = "auth.html?mode=login&role=vendor&email=" + encodeURIComponent(String(user.email || "")) + "&next=dashboard.html";
          return;
        }
        J.toast("Your store draft is saved only in this browser; it is not live or backed up online yet. Keep this browser data and retry sync from your dashboard. " + error.message, true);
        location.href = "dashboard.html";
        return;
      }
      finally {
        submitButton.disabled = false;
      }
      const currentStores = J.getStores();
      const createdStore = currentStores.find(function (store) { return store.ownerId === user.id; });
      J.navigateAccount();
      J.addNotification(user.id, "Your vendor account is ready", (createdStore && createdStore.name || "Your store") + " now appears in the JOVAN marketplace.", "welcome");
      await J.flush();
      J.toast("Your JOVAN store is published!");
      location.href = "dashboard.html";
    });
  }
  function renderDashboardPanel(view) {
    const user = J.currentUser(), root = document.getElementById("dashboard-content"); if (!user || !root) return;
    if (view === "wishlist") renderWishlistPanel(user, root);
    else if (user.role === "vendor" && ["my-orders","profile","following"].indexOf(view) >= 0) renderCustomerPanel(user, view === "my-orders" ? "orders" : view, root);
    else if (user.role === "vendor") renderVendorPanel(user, view, root);
    else renderCustomerPanel(user, view, root);
  }
  function bindDashboardSwitches(root) {
    root.querySelectorAll("[data-switch]").forEach(function (button) {
      button.addEventListener("click", function () {
        const target = document.querySelector('[data-dash="' + button.dataset.switch + '"]');
        if (!target) { J.toast("That dashboard section is unavailable.", true); return; }
        target.click();
      });
    });
  }
  function vendorChecklistMarkup(store) {
    const tasks = [
      { label: "Tell customers what you do", detail: "Add a clear store description.", done: !!String(store.description || "").trim(), tab: "store" },
      { label: "Add your first listing", detail: "Products and services make your store discoverable.", done: !!(store.products || []).length, tab: "catalog" },
      { label: "Add a visual signature", detail: "Upload a cover or logo in Store builder.", done: !!(store.bannerImage || store.logoImage), tab: "store" },
      { label: "Set up checkout details", detail: "Add bank transfer details for customer checkout.", done: !!(store.bankName && store.accountName && store.accountNumber), tab: "store" },
      { label: "Shape your storefront with AI", detail: "Draft a design, then publish it to this store.", done: !!(store.siteDesign || store.siteConcept), href: "ai-studio.html" }
    ];
    const complete = tasks.filter(function (task) { return task.done; }).length;
    const items = tasks.map(function (task) {
      const action = task.href
        ? '<a href="' + task.href + '">' + (task.done ? "Edit draft" : "Start") + ' <span aria-hidden="true">↗</span></a>'
        : '<button type="button" data-switch="' + task.tab + '">' + (task.done ? "Review" : "Start") + ' <span aria-hidden="true">↗</span></button>';
      return '<li class="vendor-checklist-item' + (task.done ? " is-complete" : "") + '"><span class="vendor-checklist-mark" aria-hidden="true">' + (task.done ? "✓" : "＋") + '</span><span class="vendor-checklist-copy"><strong>' + J.escapeHtml(task.label) + '</strong><small>' + J.escapeHtml(task.detail) + '</small></span>' + action + '</li>';
    }).join("");
    return '<section class="vendor-checklist" aria-labelledby="vendor-checklist-title"><div class="vendor-checklist-heading"><div><span class="eyebrow">YOUR STORE, STEP BY STEP</span><h2 id="vendor-checklist-title">Build a stronger storefront</h2><p>Keep the essentials moving. Each step opens the right place to make an update.</p></div><strong class="vendor-checklist-progress">' + complete + '<span> / ' + tasks.length + ' ready</span></strong></div><div class="vendor-checklist-track" role="progressbar" aria-label="Store setup progress" aria-valuemin="0" aria-valuemax="' + tasks.length + '" aria-valuenow="' + complete + '"><span style="width:' + Math.round(complete / tasks.length * 100) + '%"></span></div><ul class="vendor-checklist-list">' + items + '</ul></section>';
  }
  function customerActionsMarkup() {
    return '<section class="customer-next-steps" aria-labelledby="customer-next-title"><div class="customer-next-heading"><span class="eyebrow">YOUR NEXT GOOD FIND</span><h2 id="customer-next-title">Make JOVAN work for you.</h2><p>Discover independent makers, save what you love, and get help whenever you need it.</p></div><div class="customer-next-grid"><a class="customer-next-action" href="marketplace.html"><span aria-hidden="true">↗</span><strong>Find your next favorite</strong><small>Explore stores and discover independent vendors.</small></a><button type="button" class="customer-next-action" data-switch="wishlist"><span aria-hidden="true">♡</span><strong>Keep a shortlist</strong><small>Revisit products and work you have saved.</small></button><a class="customer-next-action" href="ai-studio.html#concierge"><span aria-hidden="true">✳</span><strong>Ask the JOVAN Concierge</strong><small>Get help with shopping, accounts, and order steps.</small></a></div></section>';
  }
  function renderVendorEarnings(user, root) {
    const accountId = user.authId || user.id;
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const orders = J.getOrders().filter(function (order) {
      return order.vendorId === accountId && order.status === "Completed";
    });
    const monthOrders = orders.filter(function (order) {
      return Date.parse(order.createdAt || "") >= monthStart;
    });
    const gross = monthOrders.reduce(function (total, order) { return total + (Number(order.total) || 0); }, 0);
    const commissionRate = Number(user.commissionRate || 0);
    const commission = Math.round(gross * commissionRate);
    const planName = String(user.planName || "Founding launch");
    const planDetail = commissionRate
      ? "Your current commission rate is " + Math.round(commissionRate * 100) + "%."
      : "Your launch account has no commission charge.";
    root.innerHTML = '<div class="panel-title-row"><div><h2>Earnings &amp; plan</h2><p>See the value JOVAN has delivered and understand your current plan.</p></div><a class="button button-outline" href="pricing.html">Review pricing ↗</a></div>' +
      '<section class="dashboard-stat-grid"><article class="dashboard-stat"><span>THIS MONTH</span><strong>' + J.formatMoney(gross, "NGN") + '</strong><small>Completed sales</small></article><article class="dashboard-stat"><span>ORDERS</span><strong>' + monthOrders.length + '</strong><small>Completed this month</small></article><article class="dashboard-stat"><span>JOVAN COMMISSION</span><strong>' + J.formatMoney(commission, "NGN") + '</strong><small>' + J.escapeHtml(planDetail) + '</small></article></section>' +
      '<section class="dashboard-subpanel earnings-value-card"><span class="eyebrow">VALUE DELIVERED THIS MONTH</span><h3>JOVAN brought you ' + monthOrders.length + ' completed order' + (monthOrders.length === 1 ? "" : "s") + ' and ' + J.formatMoney(gross, "NGN") + ' in sales.</h3><p>Keep your catalog current and share a broadcast to give buyers a reason to return.</p></section>' +
      '<section class="dashboard-subpanel earnings-plan-card"><div><span class="eyebrow">PLAN STATUS</span><h3>' + J.escapeHtml(planName) + '</h3><p>' + J.escapeHtml(planDetail) + ' Paid upgrades are optional and will be announced before any change.</p></div><a class="button button-primary" href="pricing.html">Explore Pro &amp; Featured ↗</a></section>' +
      '<section class="dashboard-subpanel"><h3>How earnings are calculated</h3><p class="form-hint">This dashboard uses completed orders stored on this device. Commission totals are estimates until the Paystack split-payment system is connected. Buyers are never charged a JOVAN surcharge.</p></section>';
  }
  function renderVendorPanel(user, view, root) {
    const accountId = user.authId || user.id;
    let store = J.getStores().find(function (item) { return item.ownerId === accountId; });
    if (!store) {
      store = sharedStoreCache.find(function (item) { return item.ownerId === accountId; }) || null;
    }
    if (!store && user.storeId) {
      const stores = J.getStores();
      const linkedStore = stores.find(function (item) { return item.id === user.storeId; });
      if (linkedStore) {
        store = Object.assign({}, linkedStore, { ownerId: accountId });
        const repaired = stores.map(function (item) { return item.id === linkedStore.id ? store : item; });
        if (J.write(K.stores, repaired)) {
          J.flush().then(function () { return publishSharedStore(store); }).catch(function (error) {
            console.error("Could not restore the linked vendor store sync:", error.message);
            J.toast("Your saved store is back in the dashboard, but Supabase sync needs attention.", true);
          });
        }
      }
    }
    if (!store && sharedStoreLoadError) {
      root.innerHTML = '<div class="empty-state store-load-error" role="status"><strong>We could not confirm your saved store.</strong>Your online store has not been removed. Retry the connection before creating another one.<button type="button" class="button button-outline" data-retry-store-list>Retry store check</button></div>';
      root.querySelector("[data-retry-store-list]").addEventListener("click", async function (event) {
        const button = event.currentTarget;
        button.disabled = true;
        const loaded = await J.retryStoreSync();
        if (loaded) renderDashboardPanel(view);
        else button.disabled = false;
      });
      return;
    }
    if (!store) { root.innerHTML = '<div class="empty-state"><strong>Your store needs a home.</strong>Create a store profile to get started. <a class="store-link" href="dashboard.html?mode=vendor-setup">Create a new store ↗</a></div>'; return; }
    const orders = J.getOrders().filter(function (order) { return order.vendorId === accountId; });
    if (view === "earnings") {
      renderVendorEarnings(user, root);
    } else if (view === "overview") {
      const pending = orders.filter(function (order) { return order.status === "Pending"; }).length;
      const listingCount = (store.products || []).length + (store.portfolio || []).length;
      const broadcastCount = J.read(K.broadcasts, []).filter(function (item) { return item.ownerId === accountId; }).length;
      root.innerHTML = '<section class="vendor-store-spotlight" style="--store-tone:' + safeThemeColor(store.theme) + '"><div class="spotlight-copy"><span class="spotlight-kicker"><i></i> YOUR STORE IS LIVE ON JOVAN</span><h2>' + J.escapeHtml(store.name) + '</h2><p>' + J.escapeHtml(store.description || "Your public storefront is ready for its next chapter.") + '</p><div class="spotlight-actions"><a class="button button-light" href="store.html?store=' + encodeURIComponent(store.id) + '">Visit public store <span>↗</span></a><button type="button" class="button button-outline" data-switch="store">Edit storefront</button></div></div><span class="spotlight-sigil" aria-hidden="true">✳</span></section><div class="dashboard-stat-grid"><article class="dashboard-stat"><span>PRODUCTS &amp; WORK</span><strong>' + listingCount + '</strong><small>Published in your store</small></article><article class="dashboard-stat"><span>PRIVATE ORDERS</span><strong>' + orders.length + '</strong><small>' + pending + ' waiting for your attention</small></article><article class="dashboard-stat"><span>LIVE UPDATES</span><strong>' + broadcastCount + '</strong><small>Broadcasts shared with followers</small></article></div><section class="dashboard-quick-section"><div class="panel-title-row"><div><span class="eyebrow">KEEP YOUR MOMENTUM</span><h2>Your next move</h2><p>Jump straight into the work that grows your store.</p></div></div><div class="dashboard-quick-grid"><button type="button" class="dashboard-quick-card" data-switch="catalog"><span class="quick-card-icon">＋</span><strong>Add a product or service</strong><small>Keep your storefront fresh and shoppable.</small><b>Open your catalog ↗</b></button><button type="button" class="dashboard-quick-card" data-switch="broadcasts"><span class="quick-card-icon">✳</span><strong>Tell your story</strong><small>Share a new arrival, offer, or business update.</small><b>Publish a broadcast ↗</b></button><button type="button" class="dashboard-quick-card" data-switch="orders"><span class="quick-card-icon">↗</span><strong>Manage customer orders</strong><small>Review private order details and update progress.</small><b>Open your inbox ↗</b></button></div></section>';
      const onlineStore = sharedStoreCache.find(function (item) { return item.id === store.id && item.ownerId === accountId; });
      const localUpdatedAt = Date.parse(store.updatedAt || store.createdAt || "");
      const onlineUpdatedAt = Date.parse(onlineStore && (onlineStore.updatedAt || onlineStore.createdAt) || "");
      const storeIsShared = !!onlineStore && (!Number.isFinite(localUpdatedAt) || localUpdatedAt <= onlineUpdatedAt);
      const spotlight = root.querySelector(".vendor-store-spotlight");
      let checklistAnchor = spotlight;
      if (!storeIsShared) {
        const status = spotlight.querySelector(".spotlight-kicker");
        status.classList.add("is-local");
        status.innerHTML = '<i aria-hidden="true"></i> SAVED IN THIS BROWSER';
        const previewLink = spotlight.querySelector(".spotlight-actions a");
        previewLink.href = "ai-studio.html";
        previewLink.innerHTML = 'Preview in AI Studio <span aria-hidden="true">↗</span>';
        const syncNotice = document.createElement("section");
        syncNotice.className = "store-sync-notice";
        syncNotice.setAttribute("role", "status");
        const needsLogin = /sign in/i.test(sharedStoreSyncError);
        const statusCopy = needsLogin
          ? ["Your store is saved only in this browser.", "Log in with the existing email used for your JOVAN account to publish it online."]
          : sharedStoreLoadError
          ? ["We could not confirm your online store.", "Your browser copy is kept. Retry the connection before treating the store as missing."]
          : onlineStore
            ? ["Your latest changes are saved only in this browser.", "The last confirmed version is still live. Keep this browser data and retry sync."]
            : ["Your store is saved only in this browser—not live yet.", "Keep this browser data until cloud sync succeeds. Retry when you are online."];
        syncNotice.innerHTML = '<span><strong>' + statusCopy[0] + '</strong><small>' + statusCopy[1] + '</small></span><button type="button" class="button button-outline" data-retry-store-sync>' + (needsLogin ? "Log in to publish" : "Retry sync") + '</button>';
        spotlight.insertAdjacentElement("afterend", syncNotice);
        checklistAnchor = syncNotice;
        syncNotice.querySelector("[data-retry-store-sync]").addEventListener("click", async function (event) {
          const button = event.currentTarget;
          button.disabled = true;
          if (needsLogin) {
            location.href = "auth.html?mode=login&role=vendor&email=" + encodeURIComponent(String(user.email || "")) + "&next=dashboard.html";
            return;
          }
          try {
            const loaded = await J.retryStoreSync();
            const syncedStore = sharedStoreCache.find(function (item) { return item.id === store.id && item.ownerId === accountId; });
            const localTimestamp = Date.parse(store.updatedAt || store.createdAt || "");
            const remoteTimestamp = Date.parse(syncedStore && (syncedStore.updatedAt || syncedStore.createdAt) || "");
            if (!loaded || !syncedStore || (Number.isFinite(localTimestamp) && localTimestamp > remoteTimestamp)) {
              throw new Error(sharedStoreSyncError || "Supabase has not confirmed the latest store changes yet.");
            }
            J.toast("Your store is now shared on JOVAN.");
            renderDashboardPanel("overview");
          } catch (error) {
            console.error("Could not retry vendor store sync:", error.message);
            J.toast("Your store is still saved in this browser. Sync needs attention: " + error.message, true);
          } finally {
            button.disabled = false;
          }
        });
      }
      checklistAnchor.insertAdjacentHTML("afterend", vendorChecklistMarkup(store));
      const aiStorefrontAction = document.createElement("button");
      aiStorefrontAction.type = "button";
      aiStorefrontAction.className = "dashboard-quick-card";
      aiStorefrontAction.dataset.switch = "store";
      aiStorefrontAction.innerHTML = '<span class="quick-card-icon">✳</span><strong>' + (store.siteDesign || store.siteConcept ? "Edit your AI storefront" : "Set up an AI storefront") + '</strong><small>Update its title and content from your store builder.</small><b>Open storefront editor ↗</b>';
      root.querySelector(".dashboard-quick-grid").appendChild(aiStorefrontAction);
      bindDashboardSwitches(root);
    } else if (view === "store") {
      const artworkMode = store.artworkMode || (store.bannerImage || store.logoImage ? "custom" : "default");
      root.innerHTML = '<div class="panel-title-row"><div><h2>Store builder</h2><p>Make your storefront feel like the business behind it.</p></div></div><form id="store-form" class="dashboard-form"><div class="form-grid"><label>Store name<input name="name" required value="' + J.escapeHtml(store.name) + '"></label><label>Category<select name="category">' + ["Fashion","Food & Pastries","Tech","Graphic/Web Design","Beauty","Home & Living","Other"].map(function (item) { return '<option' + (item === store.category ? " selected" : "") + '>' + item + "</option>"; }).join("") + '</select></label><label>Brand color<input name="theme" type="color" value="' + J.escapeHtml(store.theme || "#b66a3d") + '"></label><label>Contact link (WhatsApp or website)<input name="contact" value="' + J.escapeHtml(store.contact || "") + '" placeholder="https://wa.me/234…"></label></div><label>Store description<textarea name="description" rows="3">' + J.escapeHtml(store.description || "") + '</textarea></label><label>Store policies<textarea name="policies" rows="2" placeholder="Delivery, returns, and custom order details">' + J.escapeHtml(store.policies || "") + '</textarea></label><section class="store-artwork-editor"><div><h3>Store artwork</h3><p class="form-hint">Use the JOVAN default artwork or make the storefront yours with a cover and logo.</p></div><label>Artwork style<select name="artworkMode"><option value="default"' + (artworkMode === "default" ? " selected" : "") + '>JOVAN default artwork</option><option value="custom"' + (artworkMode === "custom" ? " selected" : "") + '>Use my own images</option></select></label><div id="store-image-fields"' + (artworkMode === "custom" ? "" : ' class="hidden"') + '><div class="form-grid">      <label>Store cover image<input type="file" name="bannerImage" accept="image/*"><small>Choose a photo from your phone or computer; images are resized before upload.</small>' + filePreviewMarkup("store-banner-preview", store.bannerImage, "Store cover preview") + '</label><label>Store logo (optional)<input type="file" name="logoImage" accept="image/*"><small>Square images work best.</small>' + filePreviewMarkup("store-logo-preview", store.logoImage, "Store logo preview") + '</label></div></div></section><button class="button button-primary">Save store updates <span>↗</span></button></form><div class="dashboard-subpanel"><h3>Store privacy</h3><p class="form-hint">Your store profile is public. Sales, customer details, and this order inbox remain private to your account.</p></div><div class="dashboard-subpanel store-delete-panel"><h3>Delete store</h3><p class="form-hint">This removes your public storefront and payment details. Past orders and inquiries are retained.</p><button type="button" class="button button-outline" id="delete-store-button">Delete my store</button></div>';
      const storeForm = document.getElementById("store-form");
      const currentDesign = store.siteDesign && typeof store.siteDesign === "object" ? store.siteDesign : null;
      const currentSections = currentDesign && Array.isArray(currentDesign.sections) ? currentDesign.sections : [];
      const defaultSections = [
        { title: "Our story", description: "" },
        { title: "Signature work", description: "" },
        { title: "Get in touch", description: "" },
      ];
      const sectionEditorMarkup = [0, 1, 2].map(function (index) {
        const section = currentSections[index] && typeof currentSections[index] === "object" ? currentSections[index] : defaultSections[index];
        return '<fieldset class="ai-section-editor"><legend>Section ' + (index + 1) + '</legend><label>Heading<input name="sectionTitle' + index + '" maxlength="50" required value="' + J.escapeHtml(section.title || "") + '"></label><label>Text<textarea name="sectionDescription' + index + '" rows="2" maxlength="160">' + J.escapeHtml(section.description || "") + '</textarea></label></fieldset>';
      }).join("");
      const aiStoreEditor = document.createElement("section");
      aiStoreEditor.className = "dashboard-subpanel ai-store-editor";
      if (currentDesign) {
        aiStoreEditor.innerHTML = '<div class="panel-title-row"><div><h3>Edit your AI storefront</h3><p>These fields control the AI-designed section shown on your public store. Your regular store details, catalog, and portfolio remain editable above and in their dashboard tabs.</p></div><a class="store-link" href="ai-studio.html">Refine with AI ↗</a></div><form id="ai-store-edit-form" class="dashboard-form"><div class="form-grid"><label>Page title<input name="title" maxlength="70" required value="' + J.escapeHtml(currentDesign.title || store.siteTitle || store.name) + '"></label><label>Tagline<input name="tagline" maxlength="100" required value="' + J.escapeHtml(currentDesign.tagline || store.siteTagline || "") + '"></label><label>Accent color<input name="theme" type="color" value="' + J.escapeHtml(safeThemeColor(currentDesign.theme)) + '"></label></div><label>Page description<textarea name="description" rows="3" maxlength="500">' + J.escapeHtml(currentDesign.description || store.siteDescription || "") + '</textarea></label>' + sectionEditorMarkup + '<button class="button button-primary" type="submit">Save AI storefront edits <span>↗</span></button></form>';
        root.insertBefore(aiStoreEditor, storeForm.nextSibling);
        const aiStoreForm = aiStoreEditor.querySelector("#ai-store-edit-form");
        aiStoreForm.addEventListener("submit", async function (event) {
          event.preventDefault();
          const data = new FormData(aiStoreForm);
          const design = {
            title: String(data.get("title")).trim(),
            tagline: String(data.get("tagline")).trim(),
            description: String(data.get("description")).trim(),
            theme: safeThemeColor(String(data.get("theme"))),
            sections: [0, 1, 2].map(function (index) {
              return {
                title: String(data.get("sectionTitle" + index)).trim(),
                description: String(data.get("sectionDescription" + index)).trim(),
              };
            }),
          };
          const submit = aiStoreForm.querySelector('button[type="submit"]');
          submit.disabled = true;
          try {
            await saveStore(store, {
              siteDesign: design,
              siteTitle: design.title,
              siteTagline: design.tagline,
              siteDescription: design.description,
              siteUpdatedAt: new Date().toISOString(),
            }, "AI storefront edits saved.", "store");
          } catch (error) {
            console.error("Could not save AI storefront edits:", error);
            J.toast("Could not save AI storefront edits: " + error.message, true);
          } finally {
            submit.disabled = false;
          }
        });
      } else {
        aiStoreEditor.innerHTML = '<h3>AI storefront</h3><p class="form-hint">' + (store.siteConcept ? "This storefront was created with an earlier AI Studio version. Open AI Studio to revise and publish it again, or use the store profile, catalog, and portfolio controls here." : "Create a custom storefront draft from a prompt, then edit its generated content here.") + '</p><a class="button button-outline" href="ai-studio.html">' + (store.siteConcept ? "Edit in AI Studio" : "Build with AI") + ' <span>↗</span></a>';
        root.insertBefore(aiStoreEditor, storeForm.nextSibling);
      }
      document.getElementById("delete-store-button").addEventListener("click", async function (event) {
        const button = event.currentTarget;
        button.disabled = true;
        try {
          await deleteVendorStore(store, user);
        } catch (error) {
          console.error("Could not delete the vendor store:", error);
          J.toast("Could not delete the store: " + error.message, true);
        } finally {
          button.disabled = false;
        }
      });
      const paymentSettings = document.createElement("section");
      paymentSettings.className = "store-artwork-editor";
      paymentSettings.innerHTML = '<div><h3>Direct bank-transfer details</h3><p class="form-hint">Customers see these details after creating an order. Confirm payment directly with each customer before preparing or sending their order.</p></div><div class="form-grid"><label>Bank name<input name="bankName" autocomplete="off" value="' + J.escapeHtml(store.bankName || "") + '" placeholder="Your bank"></label><label>Account name<input name="accountName" autocomplete="off" value="' + J.escapeHtml(store.accountName || "") + '" placeholder="Name on the account"></label><label>Account number<input name="accountNumber" inputmode="numeric" autocomplete="off" maxlength="20" value="' + J.escapeHtml(store.accountNumber || "") + '" placeholder="Bank account number"></label></div>';
      const socialSettings = document.createElement("section");
      socialSettings.className = "store-artwork-editor";
      socialSettings.innerHTML = '<div><h3>Social handles</h3><p class="form-hint">Add your Instagram and Snapchat handles. JOVAN shows branded buttons on your public store.</p></div><div class="form-grid"><label><span class="social-label"><span class="social-logo instagram-logo" aria-hidden="true">◎</span>Instagram handle</span><input name="instagramHandle" maxlength="30" value="' + J.escapeHtml(store.instagramHandle || "") + '" placeholder="@yourhandle"></label><label><span class="social-label"><span class="social-logo snapchat-logo" aria-hidden="true">◉</span>Snapchat handle</span><input name="snapchatHandle" maxlength="30" value="' + J.escapeHtml(store.snapchatHandle || "") + '" placeholder="yourhandle"></label></div>';
      const storeSubmit = storeForm.querySelector("button");
      if (storeSubmit) {
        storeForm.insertBefore(socialSettings, storeSubmit);
        storeForm.insertBefore(paymentSettings, storeSubmit);
      }
      const imageFields = document.getElementById("store-image-fields");
      const artworkPicker = storeForm.elements.artworkMode;
      artworkPicker.addEventListener("change", function () { imageFields.classList.toggle("hidden", artworkPicker.value !== "custom"); });
      bindFilePreview(storeForm.elements.bannerImage, document.getElementById("store-banner-preview"));
      bindFilePreview(storeForm.elements.logoImage, document.getElementById("store-logo-preview"));
      storeForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        const data = new FormData(storeForm);
        const mode = String(data.get("artworkMode"));
        let bannerImage = mode === "custom" ? store.bannerImage || "" : "";
        let logoImage = mode === "custom" ? store.logoImage || "" : "";
        const submit = storeForm.querySelector('button[type="submit"], button:not([type])');
        if (submit) submit.disabled = true;
        try {
          const bannerFile = storeForm.elements.bannerImage.files[0];
          const logoFile = storeForm.elements.logoImage.files[0];
          const currentUser = J.currentUser();
          if (bannerFile) bannerImage = await saveStoreImage(await optimizeImage(bannerFile), currentUser, store, "cover");
          if (logoFile) logoImage = await saveStoreImage(await optimizeImage(logoFile), currentUser, store, "logo");
          if (mode === "custom" && !bannerImage && !logoImage) { J.toast("Upload a cover image or logo, or choose JOVAN default artwork.", true); return; }
          const bankName = String(data.get("bankName") || "").trim();
          const accountName = String(data.get("accountName") || "").trim();
          const accountNumber = String(data.get("accountNumber") || "").replace(/\D/g, "");
          const instagramHandle = normalizeSocialHandle(data.get("instagramHandle"), "instagram");
          const snapchatHandle = normalizeSocialHandle(data.get("snapchatHandle"), "snapchat");
          if (String(data.get("instagramHandle") || "").trim() && !instagramHandle) {
            J.toast("Enter a valid Instagram handle or profile URL.", true);
            return;
          }
          if (String(data.get("snapchatHandle") || "").trim() && !snapchatHandle) {
            J.toast("Enter a valid Snapchat handle or profile URL.", true);
            return;
          }
          const hasPaymentDetails = !!(bankName || accountName || accountNumber);
          if (hasPaymentDetails && (!bankName || !accountName || !/^\d{6,20}$/.test(accountNumber))) {
            J.toast("Enter the bank name, account name, and a valid account number, or leave all three blank.", true);
            return;
          }
          const changes = { name: String(data.get("name")).trim(), category: String(data.get("category")), theme: String(data.get("theme")), contact: String(data.get("contact")).trim(), description: String(data.get("description")).trim(), policies: String(data.get("policies")).trim(), artworkMode: mode, bannerImage: bannerImage, logoImage: logoImage, bankName: bankName, accountName: accountName, accountNumber: accountNumber, instagramHandle: instagramHandle, snapchatHandle: snapchatHandle };
          await saveStore(store, changes, "Store updated!", "store");
        } catch (error) {
          console.error("Could not save store profile and images:", error);
          J.toast("Could not save your store: " + error.message, true);
        } finally {
          if (submit) submit.disabled = false;
        }
      });
    } else if (view === "catalog") {
      root.innerHTML = '<div class="panel-title-row"><div><h2>Products &amp; bespoke services</h2><p>Add an item customers can buy or a service they can inquire about.</p></div></div><form id="product-form" class="dashboard-form"><div class="form-grid"><label>Listing name<input name="name" required placeholder="e.g. Signature celebration cake"></label><label>Listing type<select name="kind"><option value="product">Product</option><option value="service">Bespoke service</option></select></label><label>Price<input name="price" type="number" min="0" required placeholder="25000"></label><label>Currency<select name="currency"><option value="NGN">NGN ₦</option><option value="USD">USD $</option></select></label><label>Stock quantity (optional)<input name="stock" type="number" min="0" placeholder="Unlimited / made to order"></label><label>Product image URL (optional)<input name="imageUrl" type="url" placeholder="https://…"></label></div><label>Upload a product image<input name="imageFile" type="file" accept="image/*"><small>Choose a photo from your phone or computer; images are resized before upload.</small><img id="product-image-preview" class="image-upload-preview hidden" alt="Product image preview"></label><button class="button button-primary">Add listing <span>＋</span></button></form><div class="dashboard-subpanel"><h3>Your listings</h3>' + ((store.products || []).length ? store.products.map(function (product) { return '<div class="broadcast-row"><span>' + (safeImageUrl(product.image) ? '<img class="catalog-product-thumb" src="' + J.escapeHtml(safeImageUrl(product.image)) + '" alt="' + J.escapeHtml(product.name) + '">' : "") + '<span><strong>' + J.escapeHtml(product.name) + '</strong><small>' + (product.kind === "service" ? "Bespoke service" : "Product") + ' · ' + J.formatMoney(product.price, product.currency) + (product.stock != null ? " · Stock " + product.stock : "") + '</small></span></span><span><button class="card-action" data-edit-product="' + J.escapeHtml(product.id) + '">Edit / restock</button> <button class="card-action" data-remove-product="' + J.escapeHtml(product.id) + '">Remove</button></span></div>'; }).join("") : '<p class="form-hint">Your listings will appear here.</p>') + '</div>';
      const productForm = document.getElementById("product-form");
      bindFilePreview(productForm.elements.imageFile, document.getElementById("product-image-preview"));
      productForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const productId = "p-" + Date.now().toString(36);
        let image = safeImageUrl(data.get("imageUrl"));
        if (String(data.get("imageUrl") || "").trim() && !image) {
          J.toast("Enter a valid product image URL.", true);
          return;
        }
        try {
          const imageFile = productForm.elements.imageFile.files[0];
          if (imageFile) image = await saveStoreImage(await optimizeImage(imageFile), J.currentUser(), store, "product-" + productId);
        } catch (error) {
          J.toast(error.message, true);
          return;
        }
        const product = { id: productId, name: String(data.get("name")).trim(), kind: String(data.get("kind")), price: Number(data.get("price")), currency: String(data.get("currency")), stock: data.get("stock") ? Number(data.get("stock")) : null, image: image };
        try { await saveStore(store, { products: (store.products || []).concat([product]) }, "Listing added to your store."); }
        catch (error) { J.toast("Could not save your listing: " + error.message, true); }
      });
      root.querySelectorAll("[data-edit-product]").forEach(function (button) { button.addEventListener("click", function () { const product = store.products.find(function (item) { return item.id === button.dataset.editProduct; }); if (!product) return; const name = window.prompt("Listing name", product.name); if (name === null) return; const priceText = window.prompt("Price in " + (product.currency || "NGN"), String(product.price)); if (priceText === null) return; const price = Number(priceText); if (!Number.isFinite(price) || price < 0) { J.toast("Enter a valid non-negative price.", true); return; } const stockText = window.prompt("Stock quantity (leave blank for made to order)", product.stock == null ? "" : String(product.stock)); if (stockText === null) return; const stock = stockText.trim() === "" ? null : Number(stockText); if (stock !== null && (!Number.isInteger(stock) || stock < 0)) { J.toast("Enter a valid non-negative stock quantity.", true); return; } const products = store.products.map(function (item) { return item.id === product.id ? Object.assign({}, item, { name: name.trim(), price: price, stock: stock }) : item; }); saveStore(store, { products: products }, "Listing updated.").catch(function (error) { J.toast("Could not save your listing: " + error.message, true); }); }); });
      root.querySelectorAll("[data-remove-product]").forEach(function (button) { button.addEventListener("click", function () { saveStore(store, { products: store.products.filter(function (item) { return item.id !== button.dataset.removeProduct; }) }, "Listing removed.").catch(function (error) { J.toast("Could not remove the listing: " + error.message, true); }); }); });
    } else if (view === "promotions") {
      const promotions = store.promotions || [];
      root.innerHTML = '<div class="panel-title-row"><div><h2>Promotions</h2><p>Create a promotional banner for a sale, new arrival, or special offer.</p></div></div><form id="promotion-form" class="dashboard-form"><div class="form-grid"><label>Promotion title<input name="title" required maxlength="70" placeholder="Weekend special"></label><label>Kicker<input name="kicker" maxlength="40" placeholder="LIMITED OFFER"></label><label>Offer link (optional)<input name="link" type="url" placeholder="https://…"></label><label>Show promotion<select name="active"><option value="true">Active</option><option value="false">Hidden</option></select></label></div><label>Promotion description<textarea name="description" rows="3" required maxlength="240" placeholder="Tell customers what makes this offer special."></textarea></label><div class="form-grid"><label>Promotion image URL (optional)<input name="imageUrl" type="url" placeholder="https://…"></label></div><label>Upload a promotion image<input name="imageFile" type="file" accept="image/*"><small>Use a wide photo for the strongest promotional banner.</small><img id="promotion-image-preview" class="image-upload-preview hidden" alt="Promotion image preview"></label><button class="button button-primary">Add promotion <span>＋</span></button></form><div class="dashboard-subpanel"><h3>Your promotions</h3>' + (promotions.length ? '<div class="promotion-manager-grid">' + promotions.map(function (promo) { return '<article class="promotion-manager-card">' + (safeImageUrl(promo.image) ? '<img src="' + J.escapeHtml(safeImageUrl(promo.image)) + '" alt="' + J.escapeHtml(promo.title) + '">' : "") + '<div><strong>' + J.escapeHtml(promo.title) + '</strong><small>' + J.escapeHtml(promo.description) + '</small><span>' + (promo.active === false ? "Hidden" : "Active") + '</span></div><button class="card-action" data-remove-promotion="' + J.escapeHtml(promo.id) + '">Remove</button></article>'; }).join("") + '</div>' : '<p class="form-hint">Your active promotions will appear on your public storefront.</p>') + '</div>';
      const promotionForm = document.getElementById("promotion-form");
      bindFilePreview(promotionForm.elements.imageFile, document.getElementById("promotion-image-preview"));
      promotionForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        const data = new FormData(promotionForm);
        const itemId = "r-" + Date.now().toString(36);
        let image = safeImageUrl(data.get("imageUrl"));
        if (String(data.get("imageUrl") || "").trim() && !image) {
          J.toast("Enter a valid promotion image URL.", true);
          return;
        }
        try {
          const imageFile = promotionForm.elements.imageFile.files[0];
          if (imageFile) image = await saveStoreImage(await optimizeImage(imageFile), J.currentUser(), store, "promotion-" + itemId);
        } catch (error) {
          J.toast(error.message, true);
          return;
        }
        const item = { id: itemId, title: String(data.get("title")).trim(), kicker: String(data.get("kicker")).trim(), description: String(data.get("description")).trim(), link: String(data.get("link")).trim(), active: String(data.get("active")) !== "false", image: image, createdAt: new Date().toISOString() };
        try { await saveStore(store, { promotions: promotions.concat([item]) }, "Promotion added.", "promotions"); }
        catch (error) { J.toast("Could not save your promotion: " + error.message, true); }
      });
      root.querySelectorAll("[data-remove-promotion]").forEach(function (button) {
        button.addEventListener("click", function () {
          saveStore(store, { promotions: promotions.filter(function (item) { return item.id !== button.dataset.removePromotion; }) }, "Promotion removed.", "promotions").catch(function (error) { J.toast("Could not remove the promotion: " + error.message, true); });
        });
      });
    } else if (view === "portfolio") {
      const portfolio = store.portfolio || [];
      root.innerHTML = '<div class="panel-title-row"><div><h2>Bespoke portfolio</h2><p>Share selected work and invite customers to request a quote.</p></div></div><form id="portfolio-form" class="dashboard-form"><div class="form-grid"><label>Project / case study title<input name="title" required placeholder="A brand made for slow mornings"></label><label>Project image URL (optional)<input name="imageUrl" type="url" placeholder="https://…"><small>Or upload a project image below.</small></label></div><label>Upload a project image<input name="imageFile" type="file" accept="image/*"><small>Choose a photo from your phone or computer; images are resized before upload.</small><img id="portfolio-image-preview" class="image-upload-preview hidden" alt="Project image preview"></label><label>Project description<textarea name="description" rows="3" required placeholder="What was the brief, and what did you create?"></textarea></label><button class="button button-primary">Add portfolio piece <span>＋</span></button></form><div class="dashboard-subpanel"><h3>Your work</h3>' + (portfolio.length ? '<div class="portfolio-manager-grid">' + portfolio.map(function (item) { return '<article class="portfolio-manager-card">' + (safeImageUrl(item.image) ? '<img src="' + J.escapeHtml(safeImageUrl(item.image)) + '" alt="' + J.escapeHtml(item.title) + '">' : "") + '<div><strong>' + J.escapeHtml(item.title) + '</strong><small>' + J.escapeHtml(item.description) + '</small></div><button class="card-action" data-remove-portfolio="' + J.escapeHtml(item.id) + '">Remove</button></article>'; }).join("") + '</div>' : '<p class="form-hint">Add your first case study to start your portfolio.</p>') + '</div>';
      const portfolioForm = document.getElementById("portfolio-form");
      bindFilePreview(portfolioForm.elements.imageFile, document.getElementById("portfolio-image-preview"));
      portfolioForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        const data = new FormData(portfolioForm);
        const itemId = "c-" + Date.now().toString(36);
        let image = String(data.get("imageUrl") || "").trim();
        try {
          const imageFile = portfolioForm.elements.imageFile.files[0];
          if (imageFile) {
            image = await saveStoreImage(await optimizeImage(imageFile), J.currentUser(), store, "portfolio-" + itemId);
          }
        } catch (error) { J.toast(error.message, true); return; }
        const item = { id: itemId, title: String(data.get("title")).trim(), image: image, description: String(data.get("description")).trim() };
        try { await saveStore(store, { portfolio: portfolio.concat([item]) }, "Portfolio updated.", "portfolio"); }
        catch (error) { J.toast("Could not save your portfolio piece: " + error.message, true); }
      });
      root.querySelectorAll("[data-remove-portfolio]").forEach(function (button) { button.addEventListener("click", function () { saveStore(store, { portfolio: portfolio.filter(function (item) { return item.id !== button.dataset.removePortfolio; }) }, "Portfolio piece removed.", "portfolio").catch(function (error) { J.toast("Could not remove the portfolio piece: " + error.message, true); }); }); });
    } else if (view === "orders") {
      root.innerHTML = '<div class="panel-title-row"><div><h2>Your private order inbox</h2><p>Only orders placed with your store are shown here.</p></div></div>' + (orders.length ? '<div class="dashboard-subpanel">' + orders.map(orderMarkup).join("") + "</div>" : '<div class="empty-state"><strong>No orders just yet.</strong>When customers order from your store, they’ll show up here.</div>');
      root.querySelectorAll("[data-order-status]").forEach(function (select) { select.addEventListener("change", function () { updateOrder(select.dataset.orderStatus, select.value, user); }); });
    } else if (view === "inquiries") {
      const inquiries = J.read(K.inquiries, []).filter(function (item) { return item.vendorId === accountId; });
      root.innerHTML = '<div class="panel-title-row"><div><h2>Private bespoke inquiries</h2><p>Only you can see requests sent to your store.</p></div></div>' + (inquiries.length ? '<div class="dashboard-subpanel">' + inquiries.map(function (item) { return '<div class="broadcast-row"><span><strong>' + J.escapeHtml(item.serviceName) + ' · ' + J.escapeHtml(item.customerName) + '</strong><small>' + J.escapeHtml(item.customerPhone) + ' · ' + new Date(item.createdAt).toLocaleDateString() + '</small></span><span>' + J.escapeHtml(item.brief || "No brief provided.") + '</span></div>'; }).join("") + '</div>' : '<div class="empty-state"><strong>No inquiries yet.</strong>Custom quote requests will arrive here.</div>');
    } else if (view === "broadcasts") {
      const broadcasts = J.read(K.broadcasts, []).filter(function (item) { return item.ownerId === accountId; });
      root.innerHTML = '<div class="panel-title-row"><div><h2>Broadcasts</h2><p>Share a promotion, new arrival, flash sale, or note with the marketplace.</p></div></div><form id="broadcast-form" class="dashboard-form"><div class="form-grid"><label>Update title<input name="title" required maxlength="70" placeholder="New season, just landed"></label><label>Update type<select name="type"><option>New arrivals</option><option>Promotion</option><option>Flash sale</option><option>Announcement</option></select></label></div><label>Your update<textarea name="message" rows="3" required placeholder="Tell customers what’s new…"></textarea></label><button class="button button-primary">Publish broadcast <span>↗</span></button></form><div class="dashboard-subpanel"><h3>Published updates</h3>' + (broadcasts.length ? broadcasts.map(function (item) { return '<div class="broadcast-row"><span><strong>' + J.escapeHtml(item.title) + '</strong><small>' + J.escapeHtml(item.type) + ' · ' + new Date(item.createdAt).toLocaleDateString() + '</small></span><span>' + J.escapeHtml(item.message) + '</span></div>'; }).join("") : '<p class="form-hint">Your published updates appear here.</p>') + '</div>';
      document.getElementById("broadcast-form").addEventListener("submit", async function (event) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const item = { id: "b-" + Date.now().toString(36), ownerId: accountId, storeId: store.id, title: String(data.get("title")).trim(), type: String(data.get("type")), message: String(data.get("message")).trim(), published: true, createdAt: new Date().toISOString() };
        const all = J.read(K.broadcasts, []);
        if (!J.write(K.broadcasts, [item].concat(all))) return;
        const followers = J.read(K.follows, {});
        let customerIds = Object.keys(followers).filter(function (customerId) { return (followers[customerId] || []).indexOf(store.id) >= 0; });
        Array.from(new Set(customerIds)).filter(function (customerId) { return customerId !== accountId; }).forEach(function (customerId) {
          J.addNotification(customerId, store.name + " posted an update", item.title, "broadcast", { id: item.id, storeId: store.id });
        });
        await J.flush();
        J.toast("Broadcast published!");
        renderDashboardPanel("broadcasts");
      });
    }
    if (storeRetirementSupported === false) {
      const setupNotice = document.createElement("section");
      setupNotice.className = "store-sync-notice";
      setupNotice.setAttribute("role", "status");
      setupNotice.innerHTML = '<span><strong>Your store is online, but protection setup is incomplete.</strong><small>Run the updated SUPABASE_PUBLIC_STORES.sql and SUPABASE_STORE_DELETE.sql. Store changes will stay in this browser and deletion is paused until Supabase confirms the setup.</small></span>';
      root.prepend(setupNotice);
    }
  }
  async function deleteVendorStore(store, user) {
    let current = J.currentUser();
    if (!store || !user || !current) throw new Error("Sign in to the vendor account that owns this store.");
    const originalAccountId = user.authId || user.id;
    const originallyLinkedStoreId = user.storeId || current.storeId;
    let accountId = originalAccountId;
    const storeWasLinked = store.ownerId === originalAccountId || store.ownerId === user.id ||
      store.ownerId === current.id || store.id === originallyLinkedStoreId;
    if (!storeWasLinked) throw new Error("This store is not linked to the signed-in vendor account.");
    const supabase = await J.getSupabaseClient();
    if (!supabase) throw new Error("The online store service is unavailable. Your store was kept; reconnect before deleting it.");
    const sessionResult = await supabase.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    const authUser = sessionResult.data.session && sessionResult.data.session.user;
    if (!authUser) {
      throw new Error("Sign in to the Supabase account that owns this store before deleting it.");
    }
    if (current && authUser.email && current.email &&
      String(authUser.email).trim().toLowerCase() === String(current.email).trim().toLowerCase()) {
      current = await reconcileVendorSession(authUser, current);
      accountId = current.authId || current.id;
      const localStores = J.getStores();
      const linkedStore = localStores.find(function (item) {
        return item.id === store.id && (item.ownerId === originalAccountId || item.ownerId === accountId);
      });
      if (!linkedStore) throw new Error("This browser copy is not linked to the verified vendor account.");
      store.ownerId = accountId;
    }
    if (!store || !user || store.ownerId !== accountId || !current || (current.authId || current.id) !== accountId) {
      throw new Error("Only the signed-in store owner can delete this store.");
    }
    if (storeRetirementSupported === false) throw new Error(STORE_RETIREMENT_SETUP_ERROR);
    if (!window.confirm("Delete your public store and checkout details? This cannot be undone. Past orders and inquiries will remain.")) return;
    const existingResult = await supabase.from("jovan_public_stores")
      .select("store_id,owner_id,deleted_at")
      .eq("store_id", store.id)
      .maybeSingle();
    if (existingResult.error) throw existingResult.error;
    if (existingResult.data && existingResult.data.owner_id !== authUser.id) {
      throw new Error("This store is not owned by the signed-in account; nothing was deleted.");
    }
    if (existingResult.data && !existingResult.data.deleted_at) {
      const retirement = await supabase.from("jovan_public_stores")
        .update({ deleted_at: new Date().toISOString(), store_data: {} })
        .eq("store_id", store.id)
        .eq("owner_id", authUser.id)
        .is("deleted_at", null)
        .select("store_id");
      if (retirement.error) throw retirement.error;
      if (!Array.isArray(retirement.data) || !retirement.data.some(function (item) { return item.store_id === store.id; })) {
        throw new Error("Supabase did not confirm the store deletion. Check the owner-only policies in SUPABASE_STORE_DELETE.sql.");
      }
    }
    const paymentCleanup = await supabase.from("jovan_store_payment_details")
      .delete()
      .eq("store_id", store.id)
      .eq("owner_id", authUser.id);
    const paymentCleanupFailed = !!paymentCleanup.error;
    if (paymentCleanupFailed) {
      console.error("Could not clear private payment details after retiring the store:", paymentCleanup.error.message);
    }
    let imageCleanupFailed = false;
    try {
      const imageFolder = authUser.id + "/" + store.id;
      const images = await supabase.storage.from(STORE_IMAGE_BUCKET).list(imageFolder, { limit: 1000 });
      if (images.error) throw images.error;
      const imagePaths = (images.data || []).map(function (item) { return imageFolder + "/" + item.name; });
      if (imagePaths.length) {
        const removal = await supabase.storage.from(STORE_IMAGE_BUCKET).remove(imagePaths);
        if (removal.error) throw removal.error;
      }
    } catch (error) {
      imageCleanupFailed = true;
      console.error("Could not remove retired-store images:", error.message);
    }
    const remainingStores = J.getStores().filter(function (item) {
      return item.id !== store.id || item.ownerId !== accountId;
    });
    if (!J.write(K.stores, remainingStores)) {
      throw new Error("The store was retired online, but this browser could not remove its local copy. Reload to reconcile it.");
    }
    const users = J.read(K.users, []);
    if (Array.isArray(users)) {
      const profileIds = [user.id, current.id];
      const updatedUsers = users.map(function (item) {
        return profileIds.indexOf(item.id) >= 0 ? Object.assign({}, item, { storeId: "" }) : item;
      });
      if (!J.write(K.users, updatedUsers)) {
        throw new Error("The store was retired online, but this browser could not clear its account link. Reload to reconcile it.");
      }
    }
    const session = J.currentUser();
    if (session && [user.id, current.id].indexOf(session.id) >= 0 && !J.write(K.session, Object.assign({}, session, { storeId: "" }))) {
      throw new Error("The store was retired online, but this browser could not clear its account link. Reload to reconcile it.");
    }
    await J.flush();
    const broadcasts = J.read(K.broadcasts, []);
    if (Array.isArray(broadcasts)) {
      const remainingBroadcasts = broadcasts.filter(function (item) {
        return item.storeId !== store.id || item.ownerId !== accountId;
      });
      if (!J.write(K.broadcasts, remainingBroadcasts)) J.toast("The store was deleted, but some old broadcasts could not be removed.", true);
    }
    sharedStoreCache = sharedStoreCache.filter(function (item) { return item.id !== store.id; });
    document.dispatchEvent(new CustomEvent("jovan:stores"));
    await J.flush();
    const cleanupWarnings = [];
    if (paymentCleanupFailed) cleanupWarnings.push("private checkout details could not be cleared");
    if (imageCleanupFailed) cleanupWarnings.push("some store images could not be removed");
    J.toast(cleanupWarnings.length
      ? "Your store was deleted, but " + cleanupWarnings.join(" and ") + ". Contact support."
      : "Your store was deleted. Old browser copies will not republish it. Past orders and inquiries were kept.", cleanupWarnings.length > 0);
    renderDashboardPanel("overview");
  }
  async function saveStore(store, changes, message, view) {
    const updatedAt = new Date().toISOString();
    const candidate = await externalizeStoreImages(Object.assign({}, store, changes), J.currentUser());
    const stores = J.getStores().map(function (item) {
      return item.id === store.id && item.ownerId === store.ownerId
        ? Object.assign({}, item, candidate, { published: true, updatedAt: updatedAt })
        : item;
    });
    if (!J.write(K.stores, stores)) return false;
    await J.flush();
    const updatedStore = stores.find(function (item) { return item.id === store.id && item.ownerId === store.ownerId; });
    if (!updatedStore) { J.toast("Your store could not be found while saving.", true); return false; }
    try { await publishSharedStore(updatedStore); }
    catch (error) {
      console.error("Could not sync the vendor store:", error.message);
      J.toast("Store changes were saved in this browser, but Supabase sync needs attention: " + error.message, true);
      renderDashboardPanel(view || "catalog");
      return false;
    }
    J.toast(message);
    renderDashboardPanel(view || "catalog");
    return true;
  }
  J.updateOwnedStore = async function (changes, message, view) {
    await J.whenReady();
    const user = J.currentUser();
    if (!user || user.role !== "vendor") throw new Error("Sign in with a vendor account to edit this storefront.");
    const accountId = user.authId || user.id;
    let store = J.getStores().find(function (item) { return item.ownerId === accountId; });
    if (!store) {
      const design = changes.siteDesign && typeof changes.siteDesign === "object" ? changes.siteDesign : {};
      const timestamp = new Date().toISOString();
      store = {
        id: createStoreId(user.id),
        ownerId: accountId,
        name: String(user.businessName || (user.name ? user.name + "'s Store" : "My JOVAN Store")).trim().slice(0, 70),
        category: String(user.category || "Other"),
        description: String(changes.siteDescription || design.description || "A new independent business on JOVAN.").trim().slice(0, 500),
        theme: safeThemeColor(design.theme || "#b66a3d"),
        products: [],
        portfolio: [],
        published: true,
        createdAt: timestamp,
      };
      if (!J.write(K.stores, J.getStores().concat([store]))) {
        throw new Error("Could not create your vendor storefront in this browser.");
      }
      await J.flush();
    }
    return saveStore(store, changes, message, view || "store");
  };
  function orderMarkup(order) {
    return '<div class="order-row"><span><strong>' + J.escapeHtml(order.itemName) + '</strong><small>' + new Date(order.createdAt).toLocaleDateString() + ' · ' + J.formatMoney(order.total, order.currency) + '</small></span><span><strong>' + J.escapeHtml(order.customerName) + '</strong><small>' + J.escapeHtml(order.customerPhone) + ' · ' + J.escapeHtml(order.delivery) + '</small></span><span><span class="status-chip' + (order.status === "Completed" ? " completed" : "") + '">' + J.escapeHtml(order.paymentStatus) + '</span></span><select data-order-status="' + J.escapeHtml(order.id) + '" aria-label="Update order status">' + ["Pending","Processing","Shipped/Ready","Completed"].map(function (status) { return '<option' + (order.status === status ? " selected" : "") + '>' + status + "</option>"; }).join("") + "</select></div>";
  }
  async function updateOrder(id, status, user) {
    const accountId = user.authId || user.id;
    const orders = J.getOrders(); const order = orders.find(function (item) { return item.id === id && item.vendorId === accountId; });
    if (!order) { J.toast("Order not found in your private inbox.", true); return; }
    order.status = status; order.updatedAt = new Date().toISOString(); if (!J.write(K.orders, orders)) return;
    J.addNotification(order.customerId, "Order update: " + status, "Your " + order.itemName + " order is now " + status + ".", "order", { id: order.id });
    await J.flush();
    J.toast("Customer notified of the order update.");
  }
  function renderCustomerPanel(user, view, root) {
    const orders = J.getOrders().filter(function (order) { return order.customerId === user.id; });
    if (view === "overview" || view === "orders") {
      const orderRows = orders.map(function (order) {
        const store = publicStores().find(function (item) { return item.id === order.storeId; });
        return '<div class="order-row"><span><strong>' + J.escapeHtml(order.itemName) + '</strong><small>' + new Date(order.createdAt).toLocaleDateString() + ' · ' + J.formatMoney(order.total, order.currency) + '</small></span><span><strong>' + J.escapeHtml(store ? store.name : "JOVAN vendor") + '</strong><small>Payment: ' + J.escapeHtml(order.paymentStatus) + '</small></span><span><span class="status-chip' + (order.status === "Completed" ? " completed" : "") + '">' + J.escapeHtml(order.status) + '</span></span></div>';
      }).join("");
      if (view === "overview") {
        const follows = J.read(K.follows, {})[user.id] || [];
        root.innerHTML = '<section class="customer-spotlight"><div><span class="spotlight-kicker">YOUR JOVAN FINDS</span><h2>Make room for a new favorite.</h2><p>Explore independent stores, save pieces for later, and keep every order in one place.</p></div><div class="customer-spotlight-actions"><a class="button button-primary" href="marketplace.html">Explore stores <span>↗</span></a><button type="button" class="button button-outline" data-switch="wishlist">Open my wishlist <span>♡</span></button></div></section><div class="dashboard-stat-grid"><article class="dashboard-stat"><span>YOUR ORDERS</span><strong>' + orders.length + '</strong><small>Kept private to your account</small></article><article class="dashboard-stat"><span>FOLLOWING</span><strong>' + follows.length + '</strong><small>Stores you want to hear from</small></article><article class="dashboard-stat"><span>WISHLIST</span><strong>' + wishlistItems(user.id).length + '</strong><small>Products and work saved for later</small></article></div><div class="panel-title-row customer-orders-heading"><div><h2>Recent orders</h2><p>Updates from the stores you have ordered from.</p></div><button type="button" class="text-link" data-switch="orders">See all orders ↗</button></div>' + (orders.length ? '<div class="dashboard-subpanel">' + orderRows + '</div>' : '<div class="empty-state"><strong>Your story starts with a find.</strong>When you place an order, it will be tracked here. <a class="store-link" href="marketplace.html">Browse the marketplace ↗</a></div>');
        root.querySelector(".dashboard-stat-grid").insertAdjacentHTML("afterend", customerActionsMarkup());
        bindDashboardSwitches(root);
      } else {
        root.innerHTML = '<div class="panel-title-row"><div><h2>Your orders</h2><p>Your order history is private to your account.</p></div><a class="store-link" href="marketplace.html">Explore marketplace ↗</a></div>' + (orders.length ? '<div class="dashboard-subpanel">' + orderRows + '</div>' : '<div class="empty-state"><strong>No orders yet.</strong>When you place an order, it will be tracked here. <a class="store-link" href="marketplace.html">Browse the marketplace ↗</a></div>');
      }
    } else if (view === "profile") {
      root.innerHTML = '<div class="panel-title-row"><div><h2>Your profile</h2><p>Keep your contact and delivery preferences up to date.</p></div></div><form class="dashboard-form" id="profile-form"><div class="form-grid"><label>Full name<input name="name" required value="' + J.escapeHtml(user.name) + '"></label><label>Email<input name="email" type="email" required value="' + J.escapeHtml(user.email) + '"></label><label>Phone<input name="phone" required value="' + J.escapeHtml(user.phone) + '"></label><label>Delivery location / preferences<input name="delivery" value="' + J.escapeHtml(user.delivery || "") + '"></label></div><button class="button button-primary">Save profile <span>↗</span></button></form>';
      document.getElementById("profile-form").addEventListener("submit", async function (event) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const changes = { name: String(data.get("name")).trim(), email: String(data.get("email")).trim().toLowerCase(), phone: String(data.get("phone")).trim(), delivery: String(data.get("delivery")).trim() };
        const users = J.read(K.users, []).map(function (item) { return item.id === user.id ? Object.assign({}, item, changes) : item; });
        const updated = users.find(function (item) { return item.id === user.id; });
        if (!updated) { J.toast("Your profile could not be found.", true); return; }
        const session = Object.assign({}, updated);
        delete session.password;
        if (J.write(K.users, users) && J.write(K.session, session)) {
          await J.flush();
          J.toast("Profile updated!");
          renderDashboard();
        }
      });
    } else if (view === "following") {
      const follows = J.read(K.follows, {})[user.id] || [];
      const stores = publicStores().filter(function (store) { return follows.indexOf(store.id) >= 0; });
      root.innerHTML = '<div class="panel-title-row"><div><h2>Stores you follow</h2><p>Get notified when your favorite vendors share an update.</p></div></div>' + (stores.length ? '<div class="dashboard-card-grid">' + stores.map(function (store) { return '<article class="mini-card"><h3>' + J.escapeHtml(store.name) + '</h3><p>' + J.escapeHtml(store.category) + '</p><a class="store-link" href="marketplace.html?store=' + encodeURIComponent(store.id) + '">Explore store ↗</a></article>'; }).join("") + '</div>' : '<div class="empty-state"><strong>Your list is ready to grow.</strong>Follow a vendor from the marketplace to see them here.</div>');
    }
  }
  function renderWishlistPanel(user, root) {
    const saved = wishlistItems(user.id);
    const stores = publicStores();
    const rows = saved.map(function (entry) {
      const store = stores.find(function (item) { return item.id === entry.storeId; });
      if (!store) return '<div class="wishlist-row"><span><strong>Store no longer available</strong><p>This saved item is no longer listed.</p></span><button class="wishlist-item" type="button" data-wishlist-remove="' + J.escapeHtml(entry.storeId) + '" data-item="' + J.escapeHtml(entry.itemId) + '">Remove</button></div>';
      const product = (store.products || []).find(function (item) { return item.id === entry.itemId; });
      const portfolioItem = (store.portfolio || []).find(function (item) { return item.id === entry.itemId; });
      const title = product ? product.name : portfolioItem ? portfolioItem.title : "Listing no longer available";
      const price = product ? J.formatMoney(product.price, product.currency) : portfolioItem ? "Bespoke service" : "No longer listed";
      return '<div class="wishlist-row"><span><strong>' + J.escapeHtml(title) + '</strong><p>' + J.escapeHtml(store.name) + ' · ' + J.escapeHtml(price) + '</p></span><span class="wishlist-row-actions"><a class="store-link" href="marketplace.html?store=' + encodeURIComponent(store.id) + '">View store ↗</a><button class="wishlist-item" type="button" data-wishlist-remove="' + J.escapeHtml(store.id) + '" data-item="' + J.escapeHtml(entry.itemId) + '">Remove</button></span></div>';
    }).join("");
    root.innerHTML = '<div class="panel-title-row"><div><h2>Your wishlist</h2><p>Keep a shortlist of products and bespoke work you want to revisit.</p></div><a class="store-link" href="marketplace.html">Explore marketplace ↗</a></div>' + (saved.length ? '<div class="dashboard-subpanel">' + rows + '</div>' : '<div class="empty-state"><strong>Save something for later.</strong>Use the heart buttons inside a JOVAN store to build your wishlist. <a class="store-link" href="marketplace.html">Browse stores ↗</a></div>');
    root.querySelectorAll("[data-wishlist-remove]").forEach(function (button) { button.addEventListener("click", function () { toggleWishlist(button.dataset.wishlistRemove, button.dataset.item); }); });
  }
  document.addEventListener("DOMContentLoaded", function () {
    J.whenReady().then(async function () {
      const currentUser = J.currentUser();
      const hasVendorStore = currentUser && J.getStores().some(function (store) { return store.ownerId === currentUser.id; });
      if (currentUser && (currentUser.role === "vendor" || hasVendorStore)) {
        sharedStoreLoad = J.retryStoreSync();
      } else {
        sharedStoreLoadPending = false;
        sharedStoreLoad = Promise.resolve(true);
      }
      await sharedStoreLoad;
      if (document.getElementById("dashboard-content")) {
        try {
          await loadCustomerRelevantStores(currentUser);
        } catch (error) {
          console.error("Could not load the stores linked to this customer account:", error.message);
        }
      }
      document.addEventListener("jovan:stores", function () {
        if (document.getElementById("full-store-root")) renderFullStore();
      });
      if (document.getElementById("market-grid") || document.getElementById("marketplace-store-grid")) {
        const search = document.getElementById("store-search");
        const category = document.getElementById("store-category");
        if (search) search.addEventListener("input", function () {
          window.clearTimeout(directoryTimer);
          directoryTimer = window.setTimeout(function () { loadDirectoryPage(true); }, 250);
        });
        if (category) category.addEventListener("change", function () { loadDirectoryPage(true); });
        const loadMore = document.getElementById("store-load-more");
        if (loadMore) loadMore.addEventListener("click", function () { loadDirectoryPage(false); });
        renderStoreDirectory();
        loadDirectoryPage(true);
        const dialog = document.getElementById("store-dialog");
        if (dialog) {
          dialog.querySelector(".store-dialog-close").addEventListener("click", closeStoreDetail);
          dialog.addEventListener("click", function (event) { if (event.target === dialog) closeStoreDetail(); });
          dialog.addEventListener("close", function () { if (location.search.indexOf("store=") >= 0) history.replaceState(null, "", "marketplace.html"); });
          const selectedStore = new URLSearchParams(location.search).get("store");
          if (selectedStore) openStoreDetail(selectedStore).catch(function (error) {
            console.error("Could not load requested store:", error.message);
            J.toast("Could not load this store preview. Check your connection and try again.", true);
          });
        }
        document.addEventListener("jovan:stores", renderStoreDirectory);
        document.addEventListener("jovan:store-loading", renderStoreDirectory);
        window.addEventListener("storage", function (event) { if (event.key === K.stores) renderStoreDirectory(); });
        window.addEventListener("popstate", function () {
          const selectedStore = new URLSearchParams(location.search).get("store");
          if (selectedStore) openStoreDetail(selectedStore).catch(function (error) {
            console.error("Could not load requested store:", error.message);
            J.toast("Could not load this store preview. Check your connection and try again.", true);
          });
          else closeStoreDetail();
        });
      }
      if (document.getElementById("dashboard-content")) renderDashboard();
      if (document.getElementById("full-store-root")) renderFullStore();
    });
  });
}());
