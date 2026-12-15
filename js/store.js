(function () {
  "use strict";
  const J = window.Jovan, K = J.KEYS, COMMISSION_RATES = window.JovanCommissionRates;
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
      stores.set(store.id, store);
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
  async function filterPublicListings(store) {
    if (!store || !store.id) return store;
    const supabase = await J.getSupabaseClient();
    if (!supabase) return store;
    const result = await supabase.from("jovan_product_moderation")
      .select("product_id").eq("store_id", store.id);
    if (result.error) {
      if (result.error.code === "42P01" || result.error.code === "PGRST205") {
        console.error("Product moderation is not enabled. Run SUPABASE_TRUST.sql to enforce listing moderation.");
        return store;
      }
      throw result.error;
    }
    const hidden = new Set((result.data || []).map(function (item) { return item.product_id; }));
    store.products = (store.products || []).filter(function (item) { return !hidden.has(item.id); });
    store.portfolio = (store.portfolio || []).filter(function (item) { return !hidden.has(item.id); });
    return store;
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
    if (!result.data) {
      result = await supabase.from("jovan_public_stores")
        .select("store_id,owner_id,store_data,created_at,updated_at")
        .filter("store_data->>handle", "eq", storeId)
        .maybeSingle();
      if (result.error) throw result.error;
    }
    if (!result.data || result.data.deleted_at) return null;
    const store = await filterPublicListings(storeFromRow(result.data));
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
      const loadedStores = await Promise.all((result.data || []).filter(function (row) {
        if (row.deleted_at) return;
        const store = storeFromRow(row);
        return !!store;
      }).map(function (row) { return filterPublicListings(storeFromRow(row)); }));
      loadedStores.forEach(function (store) { if (store) cacheSharedStore(store); });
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
    [
      "id", "ownerId", "bankName", "accountName", "accountNumber", "vendorEmail",
      "bank_name", "account_name", "account_number", "vendor_email",
      "paymentDetails", "payment_details", "bankDetails", "bank_details",
      "payoutAccount", "payout_account"
    ].forEach(function (key) { delete data[key]; });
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
  function parseCsv(value) {
    const rows = [];
    let row = [], cell = "", quoted = false;
    for (let index = 0; index < value.length; index += 1) {
      const character = value[index];
      if (character === '"') {
        if (quoted && value[index + 1] === '"') { cell += '"'; index += 1; }
        else quoted = !quoted;
      } else if (character === "," && !quoted) {
        row.push(cell); cell = "";
      } else if ((character === "\n" || character === "\r") && !quoted) {
        if (character === "\r" && value[index + 1] === "\n") index += 1;
        row.push(cell); cell = "";
        if (row.some(function (item) { return item.trim() !== ""; })) rows.push(row);
        row = [];
      } else cell += character;
    }
    if (quoted) throw new Error("The CSV file has an unfinished quoted field.");
    row.push(cell);
    if (row.some(function (item) { return item.trim() !== ""; })) rows.push(row);
    return rows;
  }
  function csvCell(value) {
    let text = String(value == null ? "" : value);
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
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
    const url = "store.html?store=" + encodeURIComponent(store.id);
    if (compact) {
      return '<a class="home-store-card" href="' + url + '"><span class="store-category-label">' + J.escapeHtml(store.category || "Independent store") + '</span><div><h3>' + J.escapeHtml(store.name) + '</h3><p>' + J.escapeHtml(store.description || "A new JOVAN store, made by its vendor.") + '</p></div><div class="directory-card-foot"><span>' + listingCount + (listingCount === 1 ? " listing" : " listings") + '</span><strong>Visit store ↗</strong></div></a>';
    }
    const initials = String(store.name || "J").trim().split(/\s+/).slice(0, 2).map(function (part) { return part.charAt(0); }).join("").toUpperCase();
    const banner = safeImageUrl(store.bannerImage);
    const logo = safeImageUrl(store.logoImage);
    const artwork = (banner ? '<img class="directory-card-image" src="' + J.escapeHtml(banner) + '" alt="" loading="lazy" decoding="async">' : "") + (logo ? '<img class="directory-card-logo" src="' + J.escapeHtml(logo) + '" alt="" loading="lazy" decoding="async">' : '<span class="store-monogram" aria-hidden="true">' + J.escapeHtml(initials) + '</span>');
    return '<a class="directory-card" href="' + url + '"><div class="directory-card-art" style="--store-tone:' + safeThemeColor(store.theme) + '">' + artwork + '<span class="store-category-label">' + J.escapeHtml(store.category || "Independent store") + '</span><span class="store-open-label">↗</span></div><div class="directory-card-copy"><h3>' + J.escapeHtml(store.name) + '</h3><p>' + J.escapeHtml(store.description || "A new JOVAN store, made by its vendor.") + '</p><div class="directory-card-foot"><span>' + listingCount + (listingCount === 1 ? " listing" : " listings") + '</span><strong>Visit store ↗</strong></div></div></a>';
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
  }
  function safeContactLink(value) {
    return /^https:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(value || "") || /^https:\/\//i.test(value || "");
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
    J.toast(removing
      ? "Removed from your wishlist."
      : "Added to your wishlist. You can find it in My account.");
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
      const palette = design.palette && typeof design.palette === "object" ? design.palette : {};
      const displayFonts = { "Fraunces": "'Fraunces', Georgia, serif", "DM Sans": "'DM Sans', Arial, sans-serif", "Manrope": "Manrope, Arial, sans-serif", "Georgia": "Georgia, serif" };
      const bodyFonts = displayFonts;
      const fonts = design.fonts && typeof design.fonts === "object" ? design.fonts : {};
      const displayFont = Object.prototype.hasOwnProperty.call(displayFonts, fonts.display) ? displayFonts[fonts.display] : displayFonts.Fraunces;
      const bodyFont = Object.prototype.hasOwnProperty.call(bodyFonts, fonts.body) ? bodyFonts[fonts.body] : bodyFonts["DM Sans"];
      const primary = safeThemeColor(palette.primary || design.theme);
      const accent = safeThemeColor(palette.accent || primary);
      const background = safeThemeColor(palette.background || "#fffaf2");
      const ink = safeThemeColor(palette.ink || "#302119");
      const title = design.brandName || design.title || store.siteTitle || store.name;
      const heroHeading = design.heroHeading || design.title || store.siteTitle || store.name;
      const heroDescription = design.heroSubheading || design.description || store.siteDescription || "";
      const aboutStory = design.aboutStory || "";
      const templates = ["cake-studio", "fashion-label", "beauty-studio", "tech-shop", "home-living", "creative-services", "food-bakery", "jewellery", "wellness", "maker-market"];
      const template = templates.indexOf(design.template) >= 0 ? design.template : "maker-market";
      const cards = sections.map(function (item, index) {
        const section = item && typeof item === "object" ? item : {};
        return '<article><span>0' + (index + 1) + '</span><h4>' + J.escapeHtml(section.title || "Discover") + '</h4><p>' + J.escapeHtml(section.description || "") + '</p></article>';
      }).join("");
      return '<section class="store-detail-section public-ai-storefront" data-template="' + template + '" style="--storefront-accent:' + primary + ';--storefront-primary:' + primary + ';--storefront-secondary:' + accent + ';--storefront-background:' + background + ';--storefront-ink:' + ink + ';--storefront-display:' + displayFont + ';--storefront-body:' + bodyFont + '">' +
        '<div class="public-ai-storefront-hero"><span class="eyebrow">' + J.escapeHtml(design.tagline || "Made with intention") + '</span><h3>' + J.escapeHtml(heroHeading) + '</h3><p>' + J.escapeHtml(heroDescription) + '</p><span class="public-ai-storefront-mark" aria-hidden="true">' + J.escapeHtml(title) + '</span></div>' +
        (aboutStory ? '<div class="public-ai-storefront-about"><span class="eyebrow">A NOTE FROM THE MAKER</span><h4>' + J.escapeHtml(title) + '</h4><p>' + J.escapeHtml(aboutStory) + '</p></div>' : "") +
        '<div class="public-ai-storefront-heading"><span class="eyebrow">MADE WITH INTENTION</span><h4>Explore the studio</h4></div><div class="public-ai-storefront-grid">' + cards + '</div></section>';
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
      return '<div class="store-product-row">' + (image ? '<img class="store-product-image" src="' + J.escapeHtml(image) + '" alt="' + J.escapeHtml(product.name) + '">' : "") + '<span><strong>' + J.escapeHtml(product.name) + '</strong><small>' + (service ? "Bespoke service · " : "Product · ") + J.formatMoney(product.price, product.currency) + (product.stock == null ? "" : " · " + product.stock + " available") + '</small></span><div class="store-product-actions"><button class="wishlist-item" type="button" data-wishlist="' + J.escapeHtml(store.id) + '" data-item="' + J.escapeHtml(product.id) + '" aria-pressed="' + Boolean(saved) + '">' + (saved ? "♥ Saved" : "♡ Save") + '</button><button class="store-review-report" type="button" data-report-listing="' + J.escapeHtml(product.id) + '" data-report-store="' + J.escapeHtml(store.id) + '">Report listing</button><button class="button button-primary" data-action="' + (service ? "service" : "product") + '" data-store="' + J.escapeHtml(store.id) + '" data-product="' + J.escapeHtml(product.id) + '"' + (soldOut ? " disabled" : "") + '>' + (soldOut ? "Sold out" : service ? "Request a quote" : "Add to cart") + '</button></div></div>';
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
    return '<div class="store-detail-hero" style="--store-tone:' + safeThemeColor(store.theme) + '">' + bannerMarkup + '<div class="store-detail-hero-copy"><span class="eyebrow">' + J.escapeHtml(store.category || "Independent store") + ' · JOVAN VENDOR</span><h2>' + J.escapeHtml(store.name) + '</h2><span class="vendor-public-badge" data-vendor-badge>Vendor</span></div></div><div class="store-detail-content"><div class="store-detail-intro"><p>' + J.escapeHtml(store.description || "A new independent business on JOVAN.") + '</p><div class="store-detail-actions"><button class="button button-dark" data-follow="' + J.escapeHtml(store.id) + '">♡ Follow store</button>' + contact + '</div>' + socialLinks + '</div>' + promotionMarkup(store) + aiStorefrontMarkup(store) + '<section class="store-detail-section"><h3>What they make &amp; sell</h3>' + productRows + '</section>' + (portfolioRows ? '<section class="store-detail-section"><h3>Selected work</h3><div class="store-portfolio-grid">' + portfolioRows + '</div></section>' : "") + broadcastMarkup + (store.policies ? '<section class="store-detail-section"><h3>Good to know</h3><div class="store-policy">' + J.escapeHtml(store.policies) + '</div></section>' : "") + '<section class="store-detail-section" id="store-reviews" data-store-reviews="' + J.escapeHtml(store.id) + '"><h3>Verified-purchase reviews</h3><p role="status">Loading reviews…</p></section></div>';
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
    return '<div class="store-preview"><div class="store-detail-hero" style="--store-tone:' + safeThemeColor(store.theme) + '">' + artwork + '<div class="store-detail-hero-copy"><span class="eyebrow">' + J.escapeHtml(store.category || "Independent store") + ' · STORE PREVIEW</span><h2>' + J.escapeHtml(store.name) + '</h2></div></div><div class="store-detail-content"><p class="store-preview-description">' + J.escapeHtml(store.description || "A new independent business on JOVAN.") + '</p>' + socialLinksMarkup(store) + promotionMarkup(store) + (listingPreview ? '<section class="store-detail-section"><h3>A few things you will find</h3><div class="store-preview-list">' + listingPreview + '</div></section>' : "") + (workPreview ? '<section class="store-detail-section"><h3>Selected work</h3><div class="store-preview-work-grid">' + workPreview + '</div></section>' : "") + '<a class="button button-primary store-enter-button" href="store.html?store=' + encodeURIComponent(store.id) + '">Visit the store <span>↗</span></a></div></div>';
  }
  function bindStoreInteractions(root) {
    root.querySelectorAll("[data-action]").forEach(function (button) { button.addEventListener("click", function () { handleMarketAction(button); }); });
    root.querySelectorAll("[data-follow]").forEach(function (button) { button.addEventListener("click", function () { followStore(button.dataset.follow); }); });
    root.querySelectorAll("[data-wishlist]").forEach(function (button) { button.addEventListener("click", function () { toggleWishlist(button.dataset.wishlist, button.dataset.item); }); });
    root.querySelectorAll("[data-report-listing]").forEach(function (button) {
      button.addEventListener("click", async function () {
        const reason = window.prompt("Why should JOVAN review this listing? Include at least 10 characters.");
        if (reason == null) return;
        try {
          const client = await J.getSupabaseClient();
          const auth = client && await client.auth.getSession();
          const token = auth && auth.data && auth.data.session && auth.data.session.access_token;
          if (!token) throw new Error("Sign in to report a listing.");
          const response = await fetch("/api/trust/reviews", {
            method: "POST",
            headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "report", target_type: "product",
              target_id: button.dataset.reportListing,
              store_id: button.dataset.reportStore,
              reason: reason,
            }),
          });
          await window.JovanApi.readResponse(response, "Trust");
          J.toast("Listing report sent to JOVAN.");
        } catch (error) { J.toast(error.message, true); }
      });
    });
  }
  async function loadStoreReviews(store, root) {
    const section = root.querySelector("[data-store-reviews]");
    if (!section) return;
    try {
      if (store.ownerId) {
        try {
          const client = await J.getSupabaseClient();
          if (client) {
            const badge = await client.from("jovan_vendor_public_badges").select("tier").eq("vendor_id", store.ownerId).maybeSingle();
            if (!badge.error && badge.data) {
              const badgeNode = root.querySelector("[data-vendor-badge]");
              if (badgeNode) {
                badgeNode.textContent = badge.data.tier.charAt(0).toUpperCase() + badge.data.tier.slice(1) + " vendor";
                badgeNode.classList.add("vendor-badge-" + badge.data.tier);
              }
            }
          }
        } catch (error) { console.error("Could not load vendor trust badge:", error.message); }
      }
      const response = await fetch("/api/trust/reviews?store_id=" + encodeURIComponent(store.id), { cache: "no-store" });
      const payload = await window.JovanApi.readResponse(response, "Trust");
      const user = J.currentUser();
      let eligibleOrders = [];
      if (user && ["customer", "vendor"].indexOf(user.role) >= 0) {
        const client = await J.getSupabaseClient();
        const auth = client && await client.auth.getSession();
        const token = auth && auth.data && auth.data.session && auth.data.session.access_token;
        if (token) {
          const suffix = user.role === "vendor" ? "?view=customer" : "";
          const ordersResponse = await fetch("/api/payments/orders" + suffix, {
            headers: { Authorization: "Bearer " + token }, cache: "no-store"
          });
          if (ordersResponse.ok) {
            const orderPayload = await ordersResponse.json();
            eligibleOrders = (orderPayload.orders || []).filter(function (order) {
              return order.store_id === store.id && order.payment_status === "paid" &&
                ["delivered", "released"].indexOf(order.fulfillment_status) >= 0;
            });
          }
        }
      }
      const visibleReviews = (payload.reviews || []).filter(function (review) {
        if (!review.product_id) return true;
        const product = (store.products || []).find(function (item) { return item.id === review.product_id; });
        return product && product.reviewsEnabled !== false;
      });
      (store.products || []).forEach(function (product) {
        if (product.reviewsEnabled === false) return;
        const productReviews = visibleReviews.filter(function (review) { return review.product_id === product.id; });
        const rating = productReviews.length
          ? productReviews.reduce(function (sum, review) { return sum + Number(review.rating || 0); }, 0) / productReviews.length
          : 0;
        const ratingLink = Array.from(root.querySelectorAll("[data-product-rating]")).find(function (node) {
          return node.dataset.productRating === String(product.id);
        });
        if (!ratingLink) return;
        ratingLink.textContent = productReviews.length
          ? rating.toFixed(1) + " ★ · " + productReviews.length + (productReviews.length === 1 ? " review" : " reviews")
          : "No reviews yet";
        ratingLink.setAttribute("aria-label", productReviews.length
          ? rating.toFixed(1) + " out of 5 from " + productReviews.length + " verified product reviews"
          : "No verified product reviews yet");
      });
      const reviewRows = visibleReviews.map(function (review) {
        const product = (store.products || []).find(function (item) { return item.id === review.product_id; });
        const subject = product ? " · " + J.escapeHtml(product.name) : " · Store review";
        return '<article class="store-review"><div><strong>' + "★".repeat(review.rating) + '</strong><span>Verified purchase' + subject + '</span><time>' + J.escapeHtml(new Date(review.created_at).toLocaleDateString()) + '</time></div><p>' + J.escapeHtml(review.body || "No written comment.") + '</p>' + (review.vendor_reply ? '<blockquote>Vendor reply: ' + J.escapeHtml(review.vendor_reply) + '</blockquote>' : "") + '<button class="store-review-report" type="button" data-review-report="' + J.escapeHtml(review.id) + '">Report abuse</button></article>';
      }).join("");
      const hasReviewableOrder = eligibleOrders.some(function (order) {
        const reviewed = Array.isArray(order.reviewed_product_ids) ? order.reviewed_product_ids : [];
        return (order.items || []).some(function (item) {
          return item.product_id && item.reviews_enabled !== false && reviewed.indexOf(item.product_id) < 0;
        });
      });
      const reviewLink = hasReviewableOrder
        ? '<a class="button button-outline" href="customer-dashboard.html?tab=orders">Review a purchased product in My account ↗</a>'
        : "";
      section.innerHTML = '<h3>Verified-purchase reviews</h3>' + (reviewRows || '<p class="store-detail-empty">No verified reviews yet.</p>') + reviewLink;
      section.querySelectorAll("[data-review-report]").forEach(function (button) {
        button.addEventListener("click", async function () {
          const reason = window.prompt("Why should JOVAN review this content? Include at least 10 characters.");
          if (reason == null) return;
          try {
            const client = await J.getSupabaseClient();
            const auth = client && await client.auth.getSession();
            const token = auth && auth.data && auth.data.session && auth.data.session.access_token;
            if (!token) throw new Error("Sign in to report a review.");
            const result = await fetch("/api/trust/reviews", {
              method: "POST",
              headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
              body: JSON.stringify({ action: "report", target_type: "review", target_id: button.dataset.reviewReport, reason: reason }),
            });
            const resultData = await result.json();
            if (!result.ok) throw new Error(resultData.error || "Could not submit report.");
            J.toast("Report submitted for review.");
          } catch (error) { J.toast(error.message, true); }
        });
      });
    } catch (error) {
      root.querySelectorAll("[data-product-rating]").forEach(function (ratingLink) {
        ratingLink.textContent = "Reviews unavailable";
        ratingLink.setAttribute("aria-label", "Verified product reviews are temporarily unavailable");
      });
      section.innerHTML = '<h3>Verified-purchase reviews</h3><p role="status">Reviews could not be loaded. Please try again later.</p>';
      console.error("Could not load store reviews:", error.message);
    }
  }
  function fullStorefrontMarkup(store) {
    const user = J.currentUser();
    const products = Array.isArray(store.products) ? store.products : [];
    const portfolio = Array.isArray(store.portfolio) ? store.portfolio : [];
    const banner = safeImageUrl(store.bannerImage);
    const logo = safeImageUrl(store.logoImage);
    const tone = safeThemeColor(store.theme);
    const contact = safeContactLink(store.contact)
      ? '<a class="public-store-button public-store-button-outline" href="' + J.escapeHtml(store.contact) + '" target="_blank" rel="noopener noreferrer">Contact the maker <span aria-hidden="true">↗</span></a>'
      : "";
    const productCards = products.map(function (product) {
      const service = product.kind === "service";
      const soldOut = !service && product.stock === 0;
      const saved = user && isWishlisted(user.id, store.id, product.id);
      const image = safeImageUrl(product.image);
      const id = J.escapeHtml(product.id);
      const reviewLink = product.reviewsEnabled === false
        ? ""
        : '<a class="storefront-product-rating" href="#store-reviews" data-product-rating="' + id + '" aria-label="Loading verified product reviews">Loading reviews…</a>';
      return '<article class="storefront-product-card" id="store-product-' + id + '">' +
        (image
          ? '<img class="storefront-product-image" src="' + J.escapeHtml(image) + '" alt="' + J.escapeHtml(product.name) + '" loading="lazy">'
          : '<div class="storefront-product-placeholder" aria-hidden="true">' + J.escapeHtml(String(product.name || "").trim().charAt(0).toUpperCase()) + '</div>') +
        '<div class="storefront-product-copy"><p class="storefront-product-type">' + (service ? "Bespoke service" : "From the collection") + '</p>' +
        '<h3>' + J.escapeHtml(product.name) + '</h3>' +
        reviewLink +
        (product.description ? '<p>' + J.escapeHtml(product.description) + '</p>' : "") +
        '<div class="storefront-product-footer"><span class="storefront-product-price">' + J.formatMoney(product.price, product.currency) + '</span>' +
        (product.stock == null || service ? "" : '<span class="storefront-product-stock">' + (soldOut ? "Currently unavailable" : String(product.stock) + " available") + '</span>') + '</div>' +
        '<div class="store-product-actions"><button class="wishlist-item" type="button" data-wishlist="' + J.escapeHtml(store.id) + '" data-item="' + id + '" aria-pressed="' + Boolean(saved) + '">' + (saved ? "♥ Saved" : "♡ Save") + '</button>' +
        '<button class="store-review-report" type="button" data-report-listing="' + id + '" data-report-store="' + J.escapeHtml(store.id) + '">Report</button>' +
        '<button class="button button-primary" type="button" data-action="' + (service ? "service" : "product") + '" data-store="' + J.escapeHtml(store.id) + '" data-product="' + id + '"' + (soldOut ? " disabled" : "") + '>' +
        (soldOut ? "Sold out" : service ? "Request a quote" : "Add to cart") + '</button></div></div></article>';
    }).join("");
    const workCards = portfolio.map(function (piece) {
      const saved = user && isWishlisted(user.id, store.id, piece.id);
      const image = safeImageUrl(piece.image);
      const id = J.escapeHtml(piece.id);
      return '<article class="storefront-work-card">' +
        (image ? '<img src="' + J.escapeHtml(image) + '" alt="' + J.escapeHtml(piece.title) + '" loading="lazy">' : "") +
        '<div><h3>' + J.escapeHtml(piece.title) + '</h3>' +
        (piece.description ? '<p>' + J.escapeHtml(piece.description) + '</p>' : "") +
        '<div class="store-product-actions"><button class="wishlist-item" type="button" data-wishlist="' + J.escapeHtml(store.id) + '" data-item="' + id + '" aria-pressed="' + Boolean(saved) + '">' + (saved ? "♥ Saved" : "♡ Save") + '</button>' +
        '<button class="button button-outline" type="button" data-action="service" data-store="' + J.escapeHtml(store.id) + '" data-product="' + id + '">Ask about this work</button></div></div></article>';
    }).join("");
    const broadcasts = J.read(K.broadcasts, []).filter(function (item) {
      return item.storeId === store.id && item.published !== false;
    }).slice(0, 5);
    const broadcastMarkup = broadcasts.length
      ? '<section class="storefront-section"><div class="storefront-section-heading"><div><span class="public-store-eyebrow">NOTES FROM THE MAKER</span><h2>Latest updates</h2></div></div>' +
        broadcasts.map(function (item) {
          return '<article class="store-broadcast"><strong>' + J.escapeHtml(item.title) + '</strong><p>' + J.escapeHtml(item.message) + '</p></article>';
        }).join("") + '</section>'
      : "";
    const utilityCards = [];
    if (store.policies) {
      utilityCards.push('<article class="storefront-utility-card"><span class="public-store-eyebrow">GOOD TO KNOW</span><h2>Store policies</h2><p>' + J.escapeHtml(store.policies) + '</p></article>');
    }
    if (contact) {
      const utilityContact = safeContactLink(store.contact)
        ? '<a class="button button-outline" href="' + J.escapeHtml(store.contact) + '" target="_blank" rel="noopener noreferrer">Contact the maker ↗</a>'
        : "";
      utilityCards.push('<article class="storefront-utility-card"><span class="public-store-eyebrow">HAVE A QUESTION?</span><h2>Talk to the maker</h2><p>Ask about an item, service, or detail before you order.</p>' + utilityContact + '</article>');
    }
    const utilitiesMarkup = utilityCards.length
      ? '<section class="storefront-utilities">' + utilityCards.join("") + '</section>'
      : "";
    return '<div class="storefront-page">' +
      '<section class="storefront-hero" style="--store-tone:' + tone + '">' +
      (banner ? '<img class="storefront-hero-image" src="' + J.escapeHtml(banner) + '" alt="">' : '<div class="storefront-hero-image public-store-hero-placeholder" aria-hidden="true"></div>') +
      '<div class="storefront-hero-shade"></div><div class="storefront-hero-content">' +
      '<div class="storefront-mark">' + (logo ? '<img src="' + J.escapeHtml(logo) + '" alt="' + J.escapeHtml(store.name) + ' logo">' : '<span aria-hidden="true">' + J.escapeHtml(String(store.name || "").trim().charAt(0).toUpperCase()) + '</span>') + '</div>' +
      '<span class="storefront-eyebrow">' + J.escapeHtml(store.category || "Independent business") + ' · MADE ON JOVAN</span>' +
      '<h1>' + J.escapeHtml(store.name) + '</h1><p>' + J.escapeHtml(store.description || "A considered collection from an independent maker.") + '</p>' +
      '<span class="vendor-public-badge storefront-vendor-badge" data-vendor-badge>Vendor</span>' +
      '<div class="storefront-actions"><a class="public-store-button public-store-button-light" href="#store-products">Explore the collection <span aria-hidden="true">↓</span></a>' +
      '<button class="button button-outline" type="button" data-follow="' + J.escapeHtml(store.id) + '">♡ Follow store</button>' + contact + '</div></div></section>' +
      '<div class="storefront-body"><div class="storefront-intro"><div><span class="public-store-eyebrow">A PLACE FOR THEIR WORK</span><p>' + J.escapeHtml(store.description || "Explore products and services from this independent business.") + '</p></div>' +
      '<div class="storefront-socials">' + socialLinksMarkup(store) + '</div></div>' +
      promotionMarkup(store) + aiStorefrontMarkup(store) +
      '<section class="storefront-section" id="store-products"><div class="storefront-section-heading"><div><span class="public-store-eyebrow">THE COLLECTION</span><h2>Made by ' + J.escapeHtml(store.name) + '</h2></div><p>Browse current products and services. Product details, availability, and policies are provided by the vendor.</p></div>' +
      (productCards ? '<div class="storefront-products-grid">' + productCards + '</div>' : '<p class="public-store-empty">This maker has not published any products or services yet. Check back soon.</p>') + '</section>' +
      (workCards ? '<section class="storefront-section"><div class="storefront-section-heading"><div><span class="public-store-eyebrow">A CLOSER LOOK</span><h2>Selected work</h2></div><p>Explore past projects and ask the maker about similar work.</p></div><div class="storefront-portfolio-grid">' + workCards + '</div></section>' : "") +
      broadcastMarkup + utilitiesMarkup +
      '<section class="store-detail-section" id="store-reviews" data-store-reviews="' + J.escapeHtml(store.id) + '"><h3>Verified-purchase reviews</h3><p role="status">Loading reviews…</p></section></div></div>';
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
    root.innerHTML = '<a class="store-back-link" href="marketplace.html">← Back to the marketplace</a>' + fullStorefrontMarkup(store);
    bindStoreInteractions(root);
    loadStoreReviews(store, root);
    if (location.hash === "#store-products") {
      requestAnimationFrame(function () {
        const collection = root.querySelector("#store-products");
        if (collection) collection.scrollIntoView({ block: "start" });
      });
    }
    if (window.JovanAnalytics) window.JovanAnalytics.track("store_visit", { store_id: store.id });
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
    J.toast("You’re following this store. See your followed makers in My account.");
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
    if (button.dataset.action === "product" && window.JovanAnalytics) {
      window.JovanAnalytics.track("product_view", { store_id: store.id, product_id: product.id });
    }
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
      if (window.JovanAnalytics) window.JovanAnalytics.track("add_to_cart", { store_id: store.id, product_id: product.id });
      J.toast(product.name + " added to your cart.");
      return;
    }
    J.toast("Add this product to your cart and complete payment through verified Paystack checkout.", true);
  }
  function renderDashboard() {
    const content = document.getElementById("dashboard-content"); if (!content) return;
    const user = J.requireUser("customer-dashboard.html"); if (!user) return;
    if (user.role === "admin") {
      location.replace("admin-dashboard.html");
      return;
    }
    if (user.role === "vendor" && new URLSearchParams(location.search).get("mode") !== "vendor-setup") {
      location.replace("/JOVAN/vendor/index.html" + location.search + location.hash);
      return;
    }
    if (user.role !== "vendor" && user.role !== "customer" &&
        new URLSearchParams(location.search).get("mode") !== "vendor-setup") {
      location.replace("auth.html?mode=login");
      return;
    }
    document.getElementById("dashboard-workspace-shell").classList.remove("hidden");
    document.getElementById("dashboard-welcome").classList.remove("hidden");
    document.getElementById("dashboard-customer-notice").classList.add("hidden");
    document.getElementById("dashboard-name").textContent = user.name.split(/\s+/)[0];
    document.getElementById("dashboard-subtitle").textContent = user.role === "vendor" ? "Your business and community, all in one place." : "Your finds, orders, and favorite makers.";
    const eyebrow = document.getElementById("dashboard-eyebrow");
    if (eyebrow) eyebrow.textContent = user.role === "vendor" ? "YOUR VENDOR WORKSPACE" : "YOUR CUSTOMER SPACE";
    const primaryAction = document.getElementById("dashboard-primary-action");
    if (primaryAction) {
      primaryAction.href = user.role === "admin" ? "admin-dashboard.html" : user.role === "vendor" ? "ai-studio.html" : "marketplace.html";
      primaryAction.innerHTML = user.role === "admin"
        ? 'Open platform operations <span aria-hidden="true">↗</span>'
        : user.role === "vendor"
          ? 'Build with AI <span aria-hidden="true">↗</span>'
          : 'Explore the marketplace <span aria-hidden="true">↗</span>';
    }
    if ((user.role === "customer" || user.role === "vendor") && new URLSearchParams(location.search).get("mode") === "vendor-setup") {
      renderVendorSetup(user);
      return;
    }
    const vendor = user.role === "vendor";
    const groups = vendor
      ? [
        { label: "Store", items: [
          ["overview", "Overview", "Your store status and next moves"],
          ["store", "Store builder", "Profile, artwork, and contact links"],
          ["catalog", "Products & services", "Manage your catalog"],
          ["promotions", "Promotions", "Create promotional banners"],
          ["portfolio", "Portfolio", "Show selected work"],
        ]},
        { label: "Business", items: [
          ["analytics", "Analytics", "Track sales and store performance"],
          ["orders", "Orders", "Review and update customer orders"],
          ["inquiries", "Inquiries", "Read bespoke quote requests"],
          ["broadcasts", "Broadcasts", "Share updates with followers"],
          ["earnings", "Payment Methods", "Add your payout account and review payment activity"],
          ["trust", "Verification & reviews", "Build confidence with verified buyers"]
        ]},
        { label: "Account", items: [
          ["wishlist", "Wishlist", "Saved products and work"],
          ["security", "Account security", "Manage sign-in protection"]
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
          ["profile", "My profile", "Contact and delivery preferences"],
          ["payments", "Payment accounts", "Add or edit your Paystack or transfer account"]
        ]}
      ];
    if (vendor && user.hasCustomerAccess) {
      groups[groups.length - 1].items.push(
        ["my-orders", "My purchases", "Orders you placed as a customer"],
        ["profile", "My profile", "Contact and delivery preferences"],
        ["payments", "Payment accounts", "Add or edit your Paystack or transfer account"],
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
    const setupForm = document.getElementById("vendor-setup-form");
    const artwork = document.createElement("section");
    artwork.className = "store-artwork-editor";
    artwork.innerHTML = '<div><h3>Add your store images</h3><p class="form-hint">Choose an optional cover photo and logo now, or add them later in Store builder. Images are resized before saving.</p></div><div class="form-grid"><label>Store cover image<input type="file" name="bannerImage" accept="image/*"><small>Wide photos look best.</small>' + filePreviewMarkup("new-store-banner-preview", "", "Store cover preview") + '</label><label>Store logo<input type="file" name="logoImage" accept="image/*"><small>Square images work best.</small>' + filePreviewMarkup("new-store-logo-preview", "", "Store logo preview") + '</label></div>';
    setupForm.insertBefore(artwork, setupForm.querySelector('button[type="submit"], button:not([type])'));
    bindFilePreview(setupForm.elements.bannerImage, document.getElementById("new-store-banner-preview"));
    bindFilePreview(setupForm.elements.logoImage, document.getElementById("new-store-logo-preview"));
    setupForm.addEventListener("submit", async function (event) {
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
          location.href = "dashboard.html?tutorial=vendor";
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
        const bannerFile = form.elements.bannerImage.files[0];
        const logoFile = form.elements.logoImage.files[0];
        if (bannerFile) store.bannerImage = await imageBlobToDataUrl(await optimizeImage(bannerFile));
        if (logoFile) store.logoImage = await imageBlobToDataUrl(await optimizeImage(logoFile));
        store.artworkMode = bannerFile || logoFile ? "custom" : "default";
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
        location.href = "dashboard.html?tutorial=vendor";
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
      location.href = "dashboard.html?tutorial=vendor";
    });
  }
  function renderDashboardPanel(view) {
    const user = J.currentUser(), root = document.getElementById("dashboard-content"); if (!user || !root) return;
    if (view === "wishlist") renderWishlistPanel(user, root);
    else if (user.role === "vendor" && ["my-orders","profile","payments","following"].indexOf(view) >= 0) renderCustomerPanel(user, view === "my-orders" ? "orders" : view, root);
    else if (user.role === "vendor") renderVendorPanel(user, view, root);
    else renderCustomerPanel(user, view, root);
    if (user.role === "vendor") {
      document.dispatchEvent(new CustomEvent("jovan:dashboard-panel", { detail: { view: view, root: root } }));
    }
    if (user.role === "vendor") {
      const trial = vendorTrialState(user);
      if (trial) {
        recordVendorTrialReminder(user, trial);
        root.prepend(createVendorTrialCard(user, trial));
      }
    }
  }
  const VENDOR_TRIAL_DAYS = 12;
  const VENDOR_TRIAL_MS = VENDOR_TRIAL_DAYS * 24 * 60 * 60 * 1000;
  function vendorTrialState(user) {
    if (!user || user.role !== "vendor" || !user.vendorTermsAcceptedAt || !user.vendorTrialStartedAt) return null;
    const startedAt = Date.parse(user.vendorTrialStartedAt);
    if (!Number.isFinite(startedAt)) return null;
    const now = Date.now();
    const endsAt = startedAt + VENDOR_TRIAL_MS;
    const elapsed = Math.max(0, now - startedAt);
    return {
      startedAt: startedAt,
      endsAt: endsAt,
      active: now < endsAt,
      day: Math.min(VENDOR_TRIAL_DAYS, Math.floor(elapsed / (24 * 60 * 60 * 1000)) + 1),
      daysRemaining: Math.max(0, Math.ceil((endsAt - now) / (24 * 60 * 60 * 1000))),
      progress: Math.min(100, Math.max(0, elapsed / VENDOR_TRIAL_MS * 100))
    };
  }
  function formatTrialDate(timestamp) {
    return new Date(timestamp).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  }
  function recordVendorTrialReminder(user, trial) {
    if (!trial.active) return;
    const now = new Date();
    const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
    const reminderId = "vendor-trial-" + today;
    const notifications = J.read(K.notifications, []);
    if (Array.isArray(notifications) && notifications.some(function (item) {
      return item.userId === user.id && item.relatedId === reminderId;
    })) return;
    const remaining = trial.daysRemaining === 1 ? "1 day remains" : trial.daysRemaining + " days remain";
    J.addNotification(user.id, "Store setup: day " + trial.day + " of 12", remaining + " in your setup window. Category-based commission applies from your first successful online sale; there is no monthly vendor fee.", "vendor-trial", { id: reminderId });
  }
  function createVendorTrialCard(user, trial) {
    const status = trial.active
      ? '<strong>' + trial.daysRemaining + ' setup day' + (trial.daysRemaining === 1 ? "" : "s") + ' left</strong><span>Day ' + trial.day + ' of ' + VENDOR_TRIAL_DAYS + '</span>'
      : '<strong>Your setup window is complete</strong><span>Your store can remain live without a monthly vendor subscription.</span>';
    const card = document.createElement("section");
    card.className = "vendor-trial-card";
    card.setAttribute("aria-labelledby", "vendor-trial-title");
    card.innerHTML = '<div class="vendor-trial-heading"><div><span class="eyebrow">STORE SETUP</span><h2 id="vendor-trial-title">' + (trial.active ? "12 days to get your store ready." : "Your setup window is complete.") + '</h2><p>This is an onboarding reminder, not a fee-free sales period. Started <strong>' + formatTrialDate(trial.startedAt) + '</strong> · ends <strong>' + formatTrialDate(trial.endsAt) + '</strong>.</p></div><div class="vendor-trial-countdown">' + status + '</div></div><div class="vendor-trial-track" role="progressbar" aria-label="12-day store setup progress" aria-valuemin="0" aria-valuemax="12" aria-valuenow="' + Math.min(VENDOR_TRIAL_DAYS, Math.floor((trial.progress / 100) * VENDOR_TRIAL_DAYS)) + '"><span style="width:' + trial.progress.toFixed(1) + '%"></span></div><p class="vendor-trial-note">There is no monthly vendor fee. Category-based commission is deducted from each eligible, verified Paystack sale from the first order; Paystack processing fees are separate. Existing signed rate agreements remain in effect until their recorded expiry. Daily setup reminders appear when you sign in.</p>';
    return card;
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
  async function paymentApiRequest(path, body) {
    const supabase = await J.getSupabaseClient();
    if (!supabase) throw new Error("Secure payment sign-in is unavailable.");
    const sessionResult = await supabase.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    const session = sessionResult.data.session;
    if (!session || !session.access_token) throw new Error("Sign in again to view private payment information.");
    const response = await fetch("/api/payments/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "Accept": "application/json",
        "Authorization": "Bearer " + session.access_token,
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });
    return window.JovanApi.readResponse(response, "Payment");
  }
  async function accountSecurityRequest(body) {
    const supabase = await J.getSupabaseClient();
    if (!supabase) throw new Error("Secure account settings are unavailable.");
    const sessionResult = await supabase.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    const session = sessionResult.data.session;
    if (!session || !session.access_token) throw new Error("Sign in again to manage your payment accounts.");
    const response = await fetch("/api/account/delete", {
      method: "POST",
      headers: {
        "Accept": "application/json",
        "Authorization": "Bearer " + session.access_token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    });
    return window.JovanApi.readResponse(response, "Payment accounts");
  }
  function renderCustomerPaymentMethods(root) {
    const section = root.querySelector("#customer-payment-methods");
    if (!section) return;
    section.innerHTML = '<h3>Your saved payment accounts</h3><p role="status">Loading your private payment accounts…</p>';
    accountSecurityRequest({ action: "get_customer_payment_method" }).then(function (result) {
      if (!section.isConnected) return;
      const saved = result.method || {};
      const method = saved.method || "paystack";
      section.innerHTML = '<h3>Your saved payment accounts</h3><p class="form-hint">Add the Paystack account or direct-transfer account you want to use. These details stay private to your account and are never sent to a vendor by JOVAN automatically.</p>' +
        '<form id="customer-payment-method-form" class="dashboard-form"><label>Payment account type<select name="method"><option value="paystack"' + (method === "paystack" ? " selected" : "") + '>My Paystack account</option><option value="direct_transfer"' + (method === "direct_transfer" ? " selected" : "") + '>My direct transfer account</option></select></label>' +
        '<div data-customer-payment-fields="paystack"' + (method === "direct_transfer" ? ' hidden' : '') + '><label>Public Paystack payment-page URL<input name="paystack_url" type="url" maxlength="500"' + (method === "direct_transfer" ? "" : " required") + ' value="' + J.escapeHtml(saved.paystack_url || "") + '" placeholder="https://paystack.com/pay/…"></label></div>' +
        '<div data-customer-payment-fields="direct_transfer"' + (method === "direct_transfer" ? "" : " hidden") + '><label>Bank name<input name="bank_name" maxlength="120"' + (method === "direct_transfer" ? " required" : "") + ' value="' + J.escapeHtml(saved.bank_name || "") + '"></label>' +
        '<label>Account name<input name="account_name" maxlength="160"' + (method === "direct_transfer" ? " required" : "") + ' value="' + J.escapeHtml(saved.account_name || "") + '"></label>' +
        '<label>10-digit account number<input name="account_number" inputmode="numeric" maxlength="10" pattern="[0-9]{10}"' + (method === "direct_transfer" ? " required" : "") + ' value="' + J.escapeHtml(saved.account_number || "") + '"></label></div>' +
        '<button class="button button-primary" type="submit">Save payment account</button><p data-customer-payment-status role="status" aria-live="polite"></p></form>';
      const form = section.querySelector("#customer-payment-method-form");
      const select = form.elements.method;
      const updateFields = function () {
        section.querySelectorAll("[data-customer-payment-fields]").forEach(function (group) {
          const active = group.dataset.customerPaymentFields === select.value;
          group.hidden = !active;
          group.querySelectorAll("input").forEach(function (input) { input.required = active; });
        });
      };
      select.addEventListener("change", updateFields);
      updateFields();
      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        if (!form.reportValidity()) return;
        const submit = form.querySelector('button[type="submit"]');
        const status = form.querySelector("[data-customer-payment-status]");
        const data = new FormData(form);
        const body = { action: "set_customer_payment_method", method: String(data.get("method") || "") };
        if (body.method === "paystack") body.paystack_url = String(data.get("paystack_url") || "").trim();
        else {
          body.bank_name = String(data.get("bank_name") || "").trim();
          body.account_name = String(data.get("account_name") || "").trim();
          body.account_number = String(data.get("account_number") || "").replace(/\s/g, "");
        }
        submit.disabled = true;
        status.textContent = "Saving your private payment account…";
        try {
          const savedResult = await accountSecurityRequest(body);
          renderCustomerPaymentMethods(root);
          J.toast(savedResult.method ? "Payment account saved." : "Payment account updated.");
        } catch (error) {
          status.textContent = error.message || "Your payment account could not be saved.";
          status.setAttribute("aria-live", "assertive");
          submit.disabled = false;
        }
      });
    }).catch(function (error) {
      if (!section.isConnected) return;
      section.innerHTML = '<h3>Your saved payment accounts</h3><p class="form-hint" role="alert">' +
        J.escapeHtml(error.message || "Payment accounts could not be loaded.") + '</p>';
    });
  }
  function renderVendorCheckoutMethod(root, saved) {
    const section = root.querySelector("#vendor-checkout-methods");
    if (!section) return;
    const method = saved && saved.method || "vendor_paystack_link";
    const paystackUrl = saved && saved.paystack_url || "";
    const bankName = saved && saved.bank_name || "";
    const accountName = saved && saved.account_name || "";
    const accountNumber = saved && saved.account_number || "";
    section.innerHTML = '<h3>Customer payment method</h3><p class="form-hint">Choose how customers pay you directly. JOVAN records order status but never processes or independently verifies vendor payments. Customers see these details only in their private order flow after starting checkout.</p>' +
      '<form id="vendor-checkout-method-form" class="payment-bank-form"><label>Payment method<select name="method"><option value="vendor_paystack_link"' + (method === "vendor_paystack_link" ? " selected" : "") + '>My Paystack payment link</option><option value="bank_transfer"' + (method === "bank_transfer" ? " selected" : "") + '>Direct bank transfer</option></select></label>' +
      '<div data-vendor-checkout-fields="vendor_paystack_link"><label>Paystack payment-page URL<input name="paystack_url" type="url" maxlength="500" placeholder="https://paystack.com/pay/…" value="' + J.escapeHtml(paystackUrl) + '"></label></div>' +
      '<div data-vendor-checkout-fields="bank_transfer"><label>Bank name<input name="bank_name" maxlength="120" value="' + J.escapeHtml(bankName) + '"></label><label>Account name<input name="account_name" maxlength="160" value="' + J.escapeHtml(accountName) + '"></label><label>10-digit account number<input name="account_number" inputmode="numeric" autocomplete="off" maxlength="10" pattern="[0-9]{10}" value="' + J.escapeHtml(accountNumber) + '"></label></div>' +
      '<button class="button button-primary" type="submit">Save customer payment method</button><p data-vendor-checkout-method-status role="status" aria-live="polite"></p></form>';
    const form = section.querySelector("#vendor-checkout-method-form");
    const select = form.elements.method;
    const updateFields = function () {
      section.querySelectorAll("[data-vendor-checkout-fields]").forEach(function (group) {
        const selected = group.dataset.vendorCheckoutFields === select.value;
        group.hidden = !selected;
        group.querySelectorAll("input").forEach(function (input) { input.required = selected; });
      });
    };
    select.addEventListener("change", updateFields);
    updateFields();
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const submit = form.querySelector('button[type="submit"]');
      const status = form.querySelector("[data-vendor-checkout-method-status]");
      const formData = new FormData(form);
      submit.disabled = true;
      status.textContent = "Saving your customer payment method…";
      try {
        const body = { method: String(formData.get("method") || "") };
        if (body.method === "vendor_paystack_link") {
          body.paystack_url = String(formData.get("paystack_url") || "").trim();
        } else {
          body.bank_name = String(formData.get("bank_name") || "").trim();
          body.account_name = String(formData.get("account_name") || "").trim();
          body.account_number = String(formData.get("account_number") || "").replace(/\s/g, "");
        }
        const result = await paymentApiRequest("vendor-checkout-methods", body);
        renderVendorCheckoutMethod(root, result.method);
        const newStatus = root.querySelector("[data-vendor-checkout-method-status]");
        if (newStatus) newStatus.textContent = "Saved. The selected payment instructions will be shown to customers in their private order flow.";
      } catch (error) {
        status.textContent = error.message || "The customer payment method could not be saved.";
        status.setAttribute("aria-live", "assertive");
        submit.disabled = false;
      }
    });
  }
  function loadVendorCheckoutMethod(user, root) {
    paymentApiRequest("vendor-checkout-methods").then(function (result) {
      if (root.isConnected) renderVendorCheckoutMethod(root, result.method);
    }).catch(function (error) {
      if (!root.isConnected) return;
      const section = root.querySelector("#vendor-checkout-methods");
      if (section) section.innerHTML = '<h3>Customer payment method</h3><p class="form-hint" role="alert">' +
        J.escapeHtml(error.message || "Customer payment settings could not be loaded.") + ' The verified vendor payout account above is a separate setting.</p>';
    });
  }
  function commissionTransferMarkup() {
    return '<section class="dashboard-subpanel commission-remittance-card"><div><span class="eyebrow">JOVAN COMMISSION REMITTANCE</span><h3>Manual commission payments</h3><p>When JOVAN confirms a commission is due outside verified Paystack checkout, send it to this OPay account. Add your business name and the confirmed reference to the transfer details, then email the receipt to <a href="mailto:support@jovan.app?subject=Vendor%20commission%20payment">JOVAN Support</a>.</p></div><div class="commission-remittance-account"><span><small>BANK</small><strong>OPay</strong></span><span><small>ACCOUNT NUMBER</small><strong>8144438584</strong></span><button class="button button-outline" type="button" data-copy-commission-account>Copy account number</button></div><p class="form-hint">Commission on verified Paystack sales is already deducted from your payout. Do not transfer that commission again. JOVAN does not automatically track sales or calculate commissions for direct payments arranged outside the platform.</p><p class="commission-remittance-copy-status form-hint" data-commission-copy-status role="status"></p></section>';
  }
  function bindCommissionTransferCopy(root) {
    const button = root.querySelector("[data-copy-commission-account]");
    if (!button) return;
    button.addEventListener("click", async function () {
      try {
        await navigator.clipboard.writeText("8144438584");
        const status = root.querySelector("[data-commission-copy-status]");
        if (status) status.textContent = "OPay account number copied.";
      } catch (error) {
        console.error("Could not copy the commission account number:", error);
        const status = root.querySelector("[data-commission-copy-status]");
        if (status) status.textContent = "Copy is unavailable in this browser. Select the account number and copy it manually.";
      }
    });
  }
  function renderVendorEarnings(user, root) {
    root.innerHTML = '<div class="panel-title-row"><div><h2>Payment Methods</h2><p>Add or update the payout destination for your vendor account and review payment activity.</p></div><a class="button button-outline" href="pricing.html">View pricing ↗</a></div><p role="status">Loading your secure payment details…</p>' + commissionTransferMarkup();
    bindCommissionTransferCopy(root);
    paymentApiRequest("payouts").then(function (data) {
      if (!root.isConnected || !document.querySelector('[data-dash="earnings"].active')) return;
      const rates = Array.isArray(data.commission_rates) ? data.commission_rates : [];
      const rateValues = rates.map(function (item) { return Number(item.basis_points); }).filter(function (value) {
        return Number.isInteger(value) && value >= 0;
      });
      const rateRange = rateValues.length
        ? (Math.min.apply(Math, rateValues) / 100) + "%–" + (Math.max.apply(Math, rateValues) / 100) + "%"
        : "category-based rates";
      const commissionHint = data.fixed_plan_active
        ? "Your confirmed legacy rate agreement has no order commission until " + new Date(data.plan_expires_at).toLocaleDateString() + "."
        : "Category rates of " + rateRange + " apply from the first successful Paystack sale. The 12-day setup window does not waive commission.";
      const account = data.account;
      const payouts = Array.isArray(data.payouts) ? data.payouts : [];
      const banks = Array.isArray(data.banks) ? data.banks : [];
      const bankOptions = banks.map(function (bank) {
        return '<option value="' + J.escapeHtml(bank.code) + '">' + J.escapeHtml(bank.name) + '</option>';
      }).join("");
      const payoutRows = payouts.length ? payouts.map(function (payout) {
        return '<div class="payment-payout-row"><span><strong>' + J.escapeHtml(J.formatMoney(Number(payout.amount_kobo) / 100, "NGN")) + '</strong><small>' + new Date(payout.created_at).toLocaleDateString() + ' · ' + J.escapeHtml(String(payout.reference || "").slice(0, 18)) + '</small></span><span><strong>' + J.escapeHtml(String(payout.status || "processing")) + '</strong><small>Commission ' + J.escapeHtml(J.formatMoney(Number(payout.commission_kobo) / 100, "NGN")) + ' · Payment processing ' + J.escapeHtml(J.formatMoney(Number(payout.provider_fee_kobo) / 100, "NGN")) + '</small>' + (payout.failure_reason ? '<small>' + J.escapeHtml(payout.failure_reason) + '</small>' : '') + '</span></div>';
      }).join("") : '<p class="form-hint">Payouts appear after a paid order is delivered and released.</p>';
      root.innerHTML = '<div class="panel-title-row"><div><h2>Payment Methods</h2><p>Add or update the payout destination for your vendor account and review payment activity.</p></div><a class="button button-outline" href="pricing.html">View pricing ↗</a></div>' +
        '<section class="dashboard-subpanel earnings-plan-card"><div><span class="eyebrow">VENDOR FEES</span><h3>No monthly subscription</h3><p>' + J.escapeHtml(commissionHint) + ' Paystack processing fees are separate. Signed agreements remain in effect until their recorded expiry.</p></div><a class="button button-primary" href="pricing.html#commission-rates">View category rates ↗</a></section>' +
        commissionTransferMarkup() +
        '<section class="dashboard-subpanel" id="vendor-checkout-methods"><h3>Customer payment method</h3><p role="status">Loading your customer payment settings…</p></section>' +
        '<section class="dashboard-subpanel"><h3>Verified payout account</h3>' +
        (account ? '<p>' + J.escapeHtml(account.account_name) + ' · ' + J.escapeHtml(account.bank_name) + ' · •••• ' + J.escapeHtml(account.last_four) + '</p>' : '<p class="form-hint">Add a Nigerian account. Paystack will verify the name before JOVAN can send payouts.</p>') +
        '<form id="payment-bank-form" class="payment-bank-form"><label>Bank<select name="bank_code" required><option value="">Choose a bank</option>' + bankOptions + '</select></label><label>10-digit account number<input name="account_number" inputmode="numeric" autocomplete="off" maxlength="10" pattern="[0-9]{10}" required></label><button class="button button-primary" type="submit">Verify &amp; save payout account</button></form><p id="payment-bank-notice" role="status"></p></section>' +
        '<section class="dashboard-subpanel"><h3>Payout history</h3><div class="payment-payout-table">' + payoutRows + '</div></section>' +
        '<section class="dashboard-subpanel"><h3>About online payments</h3><p class="form-hint">JOVAN orders use verified Paystack checkout. Commission is calculated for each paid order and deducted from the vendor payout. JOVAN is not a licensed escrow service; payout timing depends on Paystack account approval, bank settlement, and applicable law.</p></section>';
      bindCommissionTransferCopy(root);
      loadVendorCheckoutMethod(user, root);
      const form = root.querySelector("#payment-bank-form");
      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        const submit = form.querySelector("button");
        const notice = root.querySelector("#payment-bank-notice");
        const data = new FormData(form);
        submit.disabled = true;
        notice.textContent = "Verifying the account with Paystack…";
        try {
          const saved = await paymentApiRequest("payouts", {
            action: "save_account",
            bank_code: String(data.get("bank_code")),
            account_number: String(data.get("account_number")).trim()
          });
          notice.textContent = "Verified and saved: " + saved.account.account_name + ", " + saved.account.bank_name + " ending " + saved.account.last_four + ".";
          renderVendorEarnings(user, root);
        } catch (error) {
          notice.textContent = error.message;
          notice.setAttribute("aria-live", "assertive");
          submit.disabled = false;
        }
      });
    }).catch(function (error) {
      if (!root.isConnected || !document.querySelector('[data-dash="earnings"].active')) return;
      root.innerHTML = '<div class="panel-title-row"><div><h2>Payment Methods</h2><p>Online payment details are private to your vendor account.</p></div></div><div class="empty-state" role="status"><strong>Payout information is not available.</strong>' + J.escapeHtml(error.message) + '<p>Verified Paystack orders and payouts remain unavailable until payment and Supabase setup is complete.</p></div>' + commissionTransferMarkup();
      bindCommissionTransferCopy(root);
    });
  }
  function paymentOrderName(order) {
    return (Array.isArray(order.items) ? order.items : []).map(function (item) {
      return String(item.name || "Product") + " × " + Number(item.quantity || 0);
    }).join(", ");
  }
  function renderOnlinePaymentOrders(user, root, customerView) {
    const previous = root.querySelector("[data-online-payment-orders]");
    if (previous) previous.remove();
    renderVendorManagedOrders(user, root, customerView);
    const section = document.createElement("section");
    section.className = "dashboard-subpanel";
    section.setAttribute("data-online-payment-orders", "");
    section.innerHTML = '<h3>Secure online-payment orders</h3><p role="status">Loading orders from your private account…</p>';
    root.appendChild(section);
    const orderRole = customerView ? "customer" : user.role;
    paymentApiRequest("orders" + (customerView ? "?view=customer" : "")).then(function (data) {
      if (!section.isConnected) return;
      const orders = Array.isArray(data.orders) ? data.orders : [];
      if (!orders.length) {
        section.innerHTML = '<h3>Secure online-payment orders</h3><p class="form-hint">No Paystack orders yet. Manual-transfer orders are shown separately in the browser-based inbox.</p>';
        return;
      }
      section.innerHTML = '<h3>Secure online-payment orders</h3><div class="payment-order-list">' + orders.map(function (order) {
        const amount = J.formatMoney(Number(order.amount_kobo) / 100, "NGN");
        const date = order.created_at ? new Date(order.created_at).toLocaleDateString() : "";
        const actions = [];
        const reviewedProducts = new Set(Array.isArray(order.reviewed_product_ids) ? order.reviewed_product_ids : []);
        const reviewableItems = (order.items || []).filter(function (item) {
          return item.product_id && item.reviews_enabled !== false && !reviewedProducts.has(item.product_id);
        });
        const canReview = orderRole === "customer" && order.payment_status === "paid" &&
          ["delivered", "released"].includes(order.fulfillment_status);
        const reviewMarkup = canReview && reviewableItems.length
          ? '<form class="customer-product-review-form" data-product-review-form data-order-id="' + J.escapeHtml(order.id) + '"><h4>Review a product from this order</h4><label>Product<select name="product_id" required>' + reviewableItems.map(function (item) {
            return '<option value="' + J.escapeHtml(item.product_id) + '">' + J.escapeHtml(item.name || "Purchased product") + '</option>';
          }).join("") + '</select></label><label>Rating<select name="rating" required><option value="5">5 — Excellent</option><option value="4">4 — Good</option><option value="3">3 — Okay</option><option value="2">2 — Poor</option><option value="1">1 — Very poor</option></select></label><label>Your review<textarea name="body" maxlength="2000" rows="3" placeholder="What should other customers know?"></textarea></label><button class="button button-outline" type="submit">Post verified product review</button></form>'
          : canReview && (order.items || []).length
            ? '<p class="form-hint">You have reviewed every eligible product in this order, or reviews were turned off for those listings.</p>'
            : "";
        if (orderRole === "vendor" && order.payment_status === "paid" && order.fulfillment_status === "processing") {
          actions.push('<button type="button" class="button button-outline" data-online-order-action="ship" data-order-id="' + J.escapeHtml(order.id) + '">Mark shipped</button>');
        }
        if (orderRole === "customer" && order.payment_status === "paid" && ["processing", "shipped"].includes(order.fulfillment_status)) {
          actions.push('<button type="button" class="button button-primary" data-online-order-action="confirm_delivery" data-order-id="' + J.escapeHtml(order.id) + '">Confirm delivery</button>');
          actions.push('<button type="button" class="button button-outline" data-online-order-action="open_dispute" data-order-id="' + J.escapeHtml(order.id) + '">Report an issue</button>');
          actions.push('<button type="button" class="button button-outline" data-online-order-action="request_refund" data-order-id="' + J.escapeHtml(order.id) + '">Request a refund</button>');
        }
        if (orderRole === "vendor" && order.dispute_status === "open") {
          actions.push('<button type="button" class="button button-outline" data-online-order-action="vendor_response" data-order-id="' + J.escapeHtml(order.id) + '">Respond to dispute</button>');
        }
        const vendorDetails = orderRole === "vendor"
          ? '<p><strong>Customer:</strong> ' + J.escapeHtml(order.customer_name || "") + ' · ' + J.escapeHtml(order.customer_phone || "") + '<br><strong>Delivery:</strong> ' + J.escapeHtml(order.delivery_address || "") + '</p>'
          : "";
        const payoutInfo = orderRole === "vendor"
          ? '<span>Commission ' + J.escapeHtml(J.formatMoney(Number(order.commission_kobo || 0) / 100, "NGN")) + '</span><span>Paystack fee ' + J.escapeHtml(J.formatMoney(Number(order.provider_fee_kobo || 0) / 100, "NGN")) + '</span>'
          : "";
        return '<article class="payment-order-card"><div><h4>' + J.escapeHtml(paymentOrderName(order)) + '</h4><p>' + J.escapeHtml(amount) + ' · ' + J.escapeHtml(date) + '</p></div>' +
          '<div class="payment-order-meta"><span>Payment: ' + J.escapeHtml(order.payment_status) + '</span><span>Delivery: ' + J.escapeHtml(order.fulfillment_status) + '</span><span>Payout: ' + J.escapeHtml(order.payout_status) + '</span>' + payoutInfo + '</div>' +
          vendorDetails +
          (order.dispute_status === "open" ? '<p><strong>Issue:</strong> ' + J.escapeHtml(order.dispute_reason || "Under review") + (order.vendor_response ? '<br><strong>Vendor response:</strong> ' + J.escapeHtml(order.vendor_response) : "") + '</p>' : "") +
          '<p class="form-hint">Reference: ' + J.escapeHtml(order.reference) + (order.auto_release_at ? ' · Automatic release review after ' + J.escapeHtml(new Date(order.auto_release_at).toLocaleDateString()) : "") + '</p>' +
          (actions.length ? '<div class="payment-order-actions">' + actions.join("") + '</div>' : "") + reviewMarkup + '</article>';
      }).join("") + '</div>';
      section.querySelectorAll("[data-online-order-action]").forEach(function (button) {
        button.addEventListener("click", async function () {
          let reason = "";
          let response = "";
          if (button.dataset.onlineOrderAction === "open_dispute" || button.dataset.onlineOrderAction === "request_refund") {
            reason = String(window.prompt("Tell JOVAN what happened (at least 10 characters).") || "").trim();
            if (reason.length < 10) return;
          }
          if (button.dataset.onlineOrderAction === "vendor_response") {
            response = String(window.prompt("Write your response to the customer (at least 10 characters).") || "").trim();
            if (response.length < 10) return;
          }
          button.disabled = true;
          try {
            await paymentApiRequest("orders", {
              action: button.dataset.onlineOrderAction,
              order_id: button.dataset.orderId,
              reason: reason,
              response: response
            });
            J.toast("Order updated.");
            renderOnlinePaymentOrders(user, root, customerView);
          } catch (error) {
            J.toast(error.message, true);
            button.disabled = false;
          }
        });
      });
      section.querySelectorAll("[data-product-review-form]").forEach(function (form) {
        form.addEventListener("submit", async function (event) {
          event.preventDefault();
          const submit = form.querySelector('button[type="submit"]');
          submit.disabled = true;
          try {
            const client = await J.getSupabaseClient();
            const auth = client && await client.auth.getSession();
            const token = auth && auth.data && auth.data.session && auth.data.session.access_token;
            if (!token) throw new Error("Sign in to the customer account that placed this order.");
            const response = await fetch("/api/trust/reviews", {
              method: "POST",
              headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
              body: JSON.stringify({
                order_id: form.dataset.orderId,
                product_id: form.elements.product_id.value,
                rating: Number(form.elements.rating.value),
                body: form.elements.body.value,
              }),
            });
            await window.JovanApi.readResponse(response, "Reviews");
            J.toast("Your verified product review is live.");
            renderOnlinePaymentOrders(user, root, customerView);
          } catch (error) {
            J.toast(error.message, true);
            submit.disabled = false;
          }
        });
      });
    }).catch(function (error) {
      if (!section.isConnected) return;
      section.innerHTML = '<h3>Secure online-payment orders</h3><p class="form-hint" role="status">' + J.escapeHtml(error.message) + '</p>';
    });
  }
  function renderVendorManagedOrders(user, root, customerView) {
    const previous = root.querySelector("[data-vendor-managed-orders]");
    if (previous) previous.remove();
    const section = document.createElement("section");
    section.className = "dashboard-subpanel";
    section.setAttribute("data-vendor-managed-orders", "");
    section.innerHTML = '<h3>Vendor-managed payment orders</h3><p role="status">Loading private order activity…</p>';
    root.appendChild(section);
    paymentApiRequest("vendor-external-orders").then(function (result) {
      if (!section.isConnected) return;
      const orders = Array.isArray(result.orders) ? result.orders : [];
      if (!orders.length) {
        section.innerHTML = '<h3>Vendor-managed payment orders</h3><p class="form-hint">Vendor Paystack-link and direct-transfer orders will appear here. JOVAN does not process or independently verify those payments.</p>';
        return;
      }
      section.innerHTML = '<h3>Vendor-managed payment orders</h3><div class="payment-order-list">' + orders.map(function (order) {
        const status = String(order.vendor_payment_status || "awaiting_payment").replace(/_/g, " ");
        const amount = J.formatMoney(Number(order.amount_kobo) / 100, order.currency || "NGN");
        const itemSummary = (order.items || []).map(function (item) {
          return String(item.name || "Product") + " × " + Number(item.quantity || 0);
        }).join(", ");
        const actions = [];
        if (customerView) {
          const actionLabel = order.vendor_payment_status === "awaiting_payment" ? "Open payment instructions" : "View payment status";
          actions.push('<a class="button button-outline" href="vendor-payment.html?order_id=' + encodeURIComponent(order.id) + '">' + actionLabel + '</a>');
        }
        if (!customerView && order.vendor_payment_status === "payment_reported") {
          actions.push('<button type="button" class="button button-primary" data-external-payment-action="confirm_payment" data-order-id="' + J.escapeHtml(order.id) + '">Confirm payment received</button>');
          actions.push('<button type="button" class="button button-outline" data-external-payment-action="reject_payment" data-order-id="' + J.escapeHtml(order.id) + '">Could not confirm</button>');
        }
        if (!customerView && order.vendor_payment_status === "vendor_confirmed") {
          actions.push('<button type="button" class="button button-outline" data-external-payment-action="retry_vendor_email" data-order-id="' + J.escapeHtml(order.id) + '">Retry order email</button>');
        }
        const statusText = order.vendor_payment_status === "vendor_confirmed"
          ? "Vendor marked payment received; JOVAN did not process or independently verify it."
          : order.vendor_payment_status === "payment_reported"
            ? "Customer submitted a payment reference for vendor review."
            : order.vendor_payment_status === "vendor_rejected"
              ? "Vendor could not confirm the reported payment."
              : "Waiting for customer payment.";
        const vendorDetails = !customerView
          ? '<p><strong>Customer:</strong> ' + J.escapeHtml(order.customer_name || "Customer") + ' · ' +
            J.escapeHtml(order.customer_email || "") + ' · ' + J.escapeHtml(order.customer_phone || "No phone") +
            '<br><strong>Delivery:</strong> ' + J.escapeHtml(order.delivery_address || "Not provided") + '</p>' +
            (order.customer_payment_reference ? '<p><strong>Customer payment reference:</strong> ' + J.escapeHtml(order.customer_payment_reference) + '</p>' : "")
          : "";
        const rejection = customerView && order.vendor_payment_rejection_reason
          ? '<p><strong>Vendor note:</strong> ' + J.escapeHtml(order.vendor_payment_rejection_reason) + '</p>'
          : "";
        return '<article class="payment-order-card"><div><h4>' + J.escapeHtml(itemSummary || order.reference) + '</h4><p>' +
          J.escapeHtml(amount) + ' · ' + J.escapeHtml(new Date(order.created_at || Date.now()).toLocaleDateString()) +
          '</p></div><div class="payment-order-meta"><span>Method: ' +
          J.escapeHtml(order.payment_method === "vendor_paystack_link" ? "Vendor Paystack link" : "Direct bank transfer") +
          '</span><span>Status: ' + J.escapeHtml(status) + '</span></div><p>' + J.escapeHtml(statusText) + '</p>' +
          '<p class="form-hint">Order reference: ' + J.escapeHtml(order.reference) + '</p>' + vendorDetails + rejection +
          (actions.length ? '<div class="payment-order-actions">' + actions.join("") + '</div>' : "") + '</article>';
      }).join("") + '</div>';
      section.querySelectorAll("[data-external-payment-action]").forEach(function (button) {
        button.addEventListener("click", async function () {
          const action = button.dataset.externalPaymentAction;
          let reason = "";
          if (action === "reject_payment") {
            reason = String(window.prompt("Explain what did not match (at least 5 characters).") || "").trim();
            if (reason.length < 5) return;
          }
          button.disabled = true;
          try {
            const result = await paymentApiRequest("vendor-external-orders", {
              action: action,
              order_id: button.dataset.orderId,
              reason: reason
            });
            if (result.notification_status === "failed") {
              J.toast("Payment confirmation was saved, but the vendor order email failed: " +
                (result.notification_error || "Retry the email from this order."), true);
            } else if (result.notification_status === "sent") {
              J.toast(action === "retry_vendor_email" ? "Order email sent." : "Payment confirmation saved and order email sent.");
            } else {
              J.toast(action === "confirm_payment" ? "Your confirmation was saved. JOVAN does not independently verify vendor payments." : "Order payment status updated.");
            }
            renderVendorManagedOrders(user, root, customerView);
          } catch (error) {
            J.toast(error.message || "The payment order could not be updated.", true);
            button.disabled = false;
          }
        });
      });
    }).catch(function (error) {
      if (!section.isConnected) return;
      section.innerHTML = '<h3>Vendor-managed payment orders</h3><p class="form-hint" role="alert">' +
        J.escapeHtml(error.message || "Vendor-managed payment orders could not be loaded.") + '</p>';
    });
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
      root.innerHTML = '<section class="vendor-store-spotlight" style="--store-tone:' + safeThemeColor(store.theme) + '"><div class="spotlight-copy"><span class="spotlight-kicker"><i></i> YOUR STORE IS LIVE ON JOVAN</span><h2>' + J.escapeHtml(store.name) + '</h2><p>' + J.escapeHtml(store.description || "Your public storefront is ready for its next chapter.") + '</p><div class="spotlight-actions"><button type="button" class="button button-light" data-switch="earnings" aria-label="Add or update your verified payout account">Add payout account <span>→</span></button><a class="button button-light" href="/stores/' + encodeURIComponent(store.id) + '">Visit public store <span>↗</span></a><button type="button" class="button button-outline" data-switch="store">Edit storefront</button><button type="button" class="button button-outline" data-share-store>Share store</button><button type="button" class="button button-outline" data-copy-store>Copy store link</button></div></div><span class="spotlight-sigil" aria-hidden="true">✳</span></section><section class="dashboard-quick-section"><div class="panel-title-row"><div><span class="eyebrow">KEEP YOUR MOMENTUM</span><h2>Your next move</h2><p>Jump straight into the work that grows your store.</p></div></div><div class="dashboard-quick-grid"><button type="button" class="dashboard-quick-card" data-switch="catalog"><span class="quick-card-icon">＋</span><strong>Add a product or service</strong><small>Keep your storefront fresh and shoppable.</small><b>Open your catalog ↗</b></button><button type="button" class="dashboard-quick-card" data-switch="broadcasts"><span class="quick-card-icon">✳</span><strong>Tell your story</strong><small>Share a new arrival, offer, or business update.</small><b>Publish a broadcast ↗</b></button><button type="button" class="dashboard-quick-card" data-switch="orders"><span class="quick-card-icon">↗</span><strong>Manage customer orders</strong><small>Review private order details and update progress.</small><b>Open your inbox ↗</b></button></div></section>';
      const storeUrl = new URL("/stores/" + encodeURIComponent(store.id), location.origin).href;
      const copyStoreButton = root.querySelector("[data-copy-store]");
      copyStoreButton.addEventListener("click", async function () {
        try {
          await navigator.clipboard.writeText(storeUrl);
          J.toast("Store link copied.");
        } catch (error) {
          console.error("Could not copy store link:", error);
          J.toast("Copy is unavailable in this browser. Use the store's address bar link instead.", true);
        }
      });
      root.querySelector("[data-share-store]").addEventListener("click", async function () {
        const shareData = { title: store.name, text: "Explore " + store.name + " on JOVAN.", url: storeUrl };
        try {
          if (navigator.share) await navigator.share(shareData);
          else window.open("https://wa.me/?text=" + encodeURIComponent(shareData.text + " " + storeUrl), "_blank", "noopener,noreferrer");
        } catch (error) {
          if (error.name !== "AbortError") {
            console.error("Could not share store:", error);
            J.toast("Your store could not be shared. Copy the link and try again.", true);
          }
        }
      });
      const onlineStore = sharedStoreCache.find(function (item) { return item.id === store.id && item.ownerId === accountId; });
      const localUpdatedAt = Date.parse(store.updatedAt || store.createdAt || "");
      const onlineUpdatedAt = Date.parse(onlineStore && (onlineStore.updatedAt || onlineStore.createdAt) || "");
      const storeIsShared = !!onlineStore && (!Number.isFinite(localUpdatedAt) || localUpdatedAt <= onlineUpdatedAt);
      const spotlight = root.querySelector(".vendor-store-spotlight");
      if (!storeIsShared) {
        root.querySelectorAll("[data-share-store], [data-copy-store]").forEach(function (button) { button.disabled = true; });
      }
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
          const title = String(data.get("title")).trim();
          const description = String(data.get("description")).trim();
          const theme = safeThemeColor(String(data.get("theme")));
          const design = Object.assign({}, currentDesign, {
            title: title,
            brandName: title,
            heroHeading: title,
            tagline: String(data.get("tagline")).trim(),
            description: description,
            heroSubheading: description,
            theme: theme,
            palette: Object.assign({}, currentDesign.palette || {}, { primary: theme }),
            sections: [0, 1, 2].map(function (index) {
              const previous = currentSections[index] && typeof currentSections[index] === "object" ? currentSections[index] : {};
              return {
                title: String(data.get("sectionTitle" + index)).trim(),
                description: String(data.get("sectionDescription" + index)).trim(),
                kind: previous.kind || "story",
              };
            }),
          });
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
      const socialSettings = document.createElement("section");
      socialSettings.className = "store-artwork-editor";
      socialSettings.innerHTML = '<div><h3>Social handles</h3><p class="form-hint">Add your Instagram and Snapchat handles. JOVAN shows branded buttons on your public store.</p></div><div class="form-grid"><label><span class="social-label"><span class="social-logo instagram-logo" aria-hidden="true">◎</span>Instagram handle</span><input name="instagramHandle" maxlength="30" value="' + J.escapeHtml(store.instagramHandle || "") + '" placeholder="@yourhandle"></label><label><span class="social-label"><span class="social-logo snapchat-logo" aria-hidden="true">◉</span>Snapchat handle</span><input name="snapchatHandle" maxlength="30" value="' + J.escapeHtml(store.snapchatHandle || "") + '" placeholder="yourhandle"></label></div>';
      const storeSubmit = storeForm.querySelector("button");
      if (storeSubmit) {
        storeForm.insertBefore(socialSettings, storeSubmit);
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
          const changes = { name: String(data.get("name")).trim(), category: String(data.get("category")), theme: String(data.get("theme")), contact: String(data.get("contact")).trim(), description: String(data.get("description")).trim(), policies: String(data.get("policies")).trim(), artworkMode: mode, bannerImage: bannerImage, logoImage: logoImage, instagramHandle: instagramHandle, snapchatHandle: snapchatHandle };
          await saveStore(store, changes, "Store updated!", "store");
        } catch (error) {
          console.error("Could not save store profile and images:", error);
          J.toast("Could not save your store: " + error.message, true);
        } finally {
          if (submit) submit.disabled = false;
        }
      });
    } else if (view === "catalog") {
      const commissionCategoryOptions = COMMISSION_RATES.categories.map(function (category) {
        return '<option value="' + category.id + '"' + (category.id === "others" ? " selected" : "") + '>' +
          J.escapeHtml(category.name) + " · " + (category.basisPoints / 100) + "%</option>";
      }).join("");
      root.innerHTML = '<div class="panel-title-row"><div><h2>Products &amp; bespoke services</h2><p>Add an item customers can buy or a service they can inquire about.</p></div></div><form id="product-form" class="dashboard-form"><div class="form-grid"><label>Listing name<input name="name" required placeholder="e.g. Signature celebration cake"></label><label>Listing type<select name="kind"><option value="product">Product</option><option value="service">Bespoke service</option></select></label><label>Price<input name="price" type="number" min="0" required placeholder="25000"></label><label>Currency<select name="currency"><option value="NGN">NGN ₦</option><option value="USD">USD $</option></select></label><label>Commission category<select name="commissionCategory" required>' + commissionCategoryOptions + '</select><small>Applies to each eligible, verified online product sale. Older listings default to Others until edited.</small></label><label>Stock quantity (optional)<input name="stock" type="number" min="0" placeholder="Unlimited / made to order"></label><label>Product image URL (optional)<input name="imageUrl" type="url" placeholder="https://…"></label></div><label>Upload a product image<input name="imageFile" type="file" accept="image/*"><small>Choose a photo from your phone or computer; images are resized before upload.</small><img id="product-image-preview" class="image-upload-preview hidden" alt="Product image preview"></label><label class="product-review-setting"><input type="checkbox" name="reviewsEnabled" checked><span><strong>Allow verified-purchase reviews</strong><small>Customers can review this listing after a paid order is delivered.</small></span></label><button class="button button-primary">Add listing <span>＋</span></button></form><div class="dashboard-subpanel"><h3>Your listings</h3>' + ((store.products || []).length ? store.products.map(function (product) { const category = COMMISSION_RATES.resolve(product.commissionCategory) || COMMISSION_RATES.fallback; const reviewsEnabled = product.reviewsEnabled !== false; return '<div class="broadcast-row"><span>' + (safeImageUrl(product.image) ? '<img class="catalog-product-thumb" src="' + J.escapeHtml(safeImageUrl(product.image)) + '" alt="' + J.escapeHtml(product.name) + '">' : "") + '<span><strong>' + J.escapeHtml(product.name) + '</strong><small>' + (product.kind === "service" ? "Bespoke service" : "Product") + ' · ' + J.formatMoney(product.price, product.currency) + ' · ' + J.escapeHtml(category.name) + ' fee ' + (category.basisPoints / 100) + '%' + (product.stock != null ? " · Stock " + product.stock : "") + ' · Reviews ' + (reviewsEnabled ? "on" : "off") + '</small></span></span><span><button type="button" class="card-action" data-toggle-product-reviews="' + J.escapeHtml(product.id) + '" aria-pressed="' + String(reviewsEnabled) + '">' + (reviewsEnabled ? "Turn reviews off" : "Turn reviews on") + '</button> <button type="button" class="card-action" data-edit-product="' + J.escapeHtml(product.id) + '">Edit / restock</button> <button type="button" class="card-action" data-remove-product="' + J.escapeHtml(product.id) + '">Remove</button></span></div>'; }).join("") : '<p class="form-hint">Your listings will appear here.</p>') + '</div>';
      const productForm = document.getElementById("product-form");
      const catalogTools = document.createElement("section");
      catalogTools.className = "dashboard-subpanel catalog-transfer-actions";
      catalogTools.innerHTML = '<h3>Bulk catalog tools</h3><p class="form-hint">Import or export up to 500 product rows using a CSV file. The expected columns are name, kind, price, currency, stock, image, description, commissionCategory, and optional reviewsEnabled. Older CSV files default to Others and allow verified reviews.</p><div class="form-actions"><button class="button button-outline" id="export-products-csv" type="button">Export products CSV</button><label class="button button-outline" for="import-products-csv">Choose product CSV</label><input id="import-products-csv" type="file" accept=".csv,text/csv" class="visually-hidden"><button class="button button-primary" id="import-products-button" type="button" disabled>Import products</button></div>';
      productForm.insertAdjacentElement("beforebegin", catalogTools);
      const importFile = catalogTools.querySelector("#import-products-csv");
      const importButton = catalogTools.querySelector("#import-products-button");
      importFile.addEventListener("change", function () { importButton.disabled = !importFile.files.length; });
      catalogTools.querySelector("#export-products-csv").addEventListener("click", function () {
        const columns = ["name", "kind", "price", "currency", "stock", "image", "description", "commissionCategory", "reviewsEnabled"];
        const lines = [columns.map(csvCell).join(",")].concat((store.products || []).map(function (product) {
          return columns.map(function (column) { return csvCell(product[column]); }).join(",");
        }));
        const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
        const fileUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = fileUrl;
        link.download = "jovan-products.csv";
        link.click();
        window.setTimeout(function () { URL.revokeObjectURL(fileUrl); }, 1000);
      });
      importButton.addEventListener("click", async function () {
        const file = importFile.files[0];
        if (!file) return;
        if (file.size > 524288) { J.toast("Choose a CSV file smaller than 512 KB.", true); return; }
        importButton.disabled = true;
        try {
          const rows = parseCsv(await file.text());
          if (rows.length < 2 || rows.length > 501) throw new Error("The CSV must contain a header and no more than 500 products.");
          const headers = rows[0].map(function (header) { return header.trim().toLowerCase(); });
          const nameIndex = headers.indexOf("name"), priceIndex = headers.indexOf("price");
          if (nameIndex < 0 || priceIndex < 0) throw new Error("The CSV needs at least name and price columns.");
          function field(row, name) { const index = headers.indexOf(name); return index < 0 ? "" : String(row[index] || "").trim(); }
          const imported = rows.slice(1).map(function (row, index) {
            if (row.length !== headers.length) throw new Error("CSV row " + (index + 2) + " has a different number of columns.");
            const name = field(row, "name");
            const kind = field(row, "kind") || "product";
            const price = Number(field(row, "price"));
            const currency = field(row, "currency") || "NGN";
            const stockValue = field(row, "stock");
            const stock = stockValue === "" ? null : Number(stockValue);
            const imageText = field(row, "image");
            const image = safeImageUrl(imageText);
            const categoryValue = field(row, "commissionCategory") || "others";
            const category = COMMISSION_RATES.resolve(categoryValue);
            if (!name || name.length > 120 || !["product", "service"].includes(kind) ||
                !Number.isFinite(price) || price < 0 || !["NGN", "USD"].includes(currency) ||
                (stock !== null && (!Number.isInteger(stock) || stock < 0)) ||
                (imageText && !image) || !category) {
              throw new Error("CSV row " + (index + 2) + " has invalid product data.");
            }
            return {
              id: "import-" + Date.now().toString(36) + "-" + index.toString(36),
              name: name,
              kind: kind,
              price: price,
              currency: currency,
              stock: stock,
              image: image,
              description: field(row, "description").slice(0, 1000),
              commissionCategory: category.id,
              reviewsEnabled: !["false", "0", "no", "off"].includes(field(row, "reviewsEnabled").toLowerCase()),
            };
          });
          await saveStore(store, { products: (store.products || []).concat(imported) }, imported.length + " products imported.");
          importFile.value = "";
        } catch (error) {
          console.error("Could not import product CSV:", error);
          J.toast(error.message || "Could not import the product CSV.", true);
        } finally {
          importButton.disabled = !importFile.files.length;
        }
      });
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
        const product = { id: productId, name: String(data.get("name")).trim(), kind: String(data.get("kind")), price: Number(data.get("price")), currency: String(data.get("currency")), stock: data.get("stock") ? Number(data.get("stock")) : null, image: image, commissionCategory: String(data.get("commissionCategory") || "others"), reviewsEnabled: data.get("reviewsEnabled") !== null };
        try { await saveStore(store, { products: (store.products || []).concat([product]) }, "Listing added to your store."); }
        catch (error) { J.toast("Could not save your listing: " + error.message, true); }
      });
      root.querySelectorAll("[data-edit-product]").forEach(function (button) {
        button.addEventListener("click", function () {
          const product = store.products.find(function (item) { return item.id === button.dataset.editProduct; });
          if (!product) return;
          const name = window.prompt("Listing name", product.name);
          if (name === null) return;
          const priceText = window.prompt("Price in " + (product.currency || "NGN"), String(product.price));
          if (priceText === null) return;
          const price = Number(priceText);
          if (!Number.isFinite(price) || price < 0) { J.toast("Enter a valid non-negative price.", true); return; }
          const currentCategory = COMMISSION_RATES.resolve(product.commissionCategory) || COMMISSION_RATES.fallback;
          const choices = COMMISSION_RATES.categories.map(function (category) {
            return category.name + " (" + category.basisPoints / 100 + "%)";
          }).join(", ");
          const categoryValue = window.prompt("Commission category. Choose a name from: " + choices, currentCategory.name);
          if (categoryValue === null) return;
          const category = COMMISSION_RATES.resolve(categoryValue);
          if (!category) { J.toast("Choose a valid commission category name from the list.", true); return; }
          const stockText = window.prompt("Stock quantity (leave blank for made to order)", product.stock == null ? "" : String(product.stock));
          if (stockText === null) return;
          const stock = stockText.trim() === "" ? null : Number(stockText);
          if (stock !== null && (!Number.isInteger(stock) || stock < 0)) { J.toast("Enter a valid non-negative stock quantity.", true); return; }
          const products = store.products.map(function (item) {
            return item.id === product.id ? Object.assign({}, item, {
              name: name.trim(), price: price, stock: stock, commissionCategory: category.id
            }) : item;
          });
          root.querySelectorAll("[data-toggle-product-reviews]").forEach(function (button) {
            button.addEventListener("click", function () {
              const productId = button.dataset.toggleProductReviews;
              const products = (store.products || []).map(function (product) {
                return product.id === productId
                  ? Object.assign({}, product, { reviewsEnabled: product.reviewsEnabled === false })
                  : product;
              });
              saveStore(store, { products: products }, "Product review setting updated.", "catalog").catch(function (error) {
                J.toast("Could not update the product review setting: " + error.message, true);
              });
            });
          });
          saveStore(store, { products: products }, "Listing updated.").catch(function (error) {
            J.toast("Could not save your listing: " + error.message, true);
          });
        });
      });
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
      renderOnlinePaymentOrders(user, root, false);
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
    if (!window.confirm("Delete your public store and its legacy private payment details? This cannot be undone. Past orders and inquiries will remain.")) return;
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
  J.updateOwnedStore = async function (changes, message, view, requestedStoreId) {
    await J.whenReady();
    const user = J.currentUser();
    if (!user || user.role !== "vendor") throw new Error("Sign in with a vendor account to edit this storefront.");
    const accountId = user.authId || user.id;
    const ownedStores = J.getStores().filter(function (item) { return item.ownerId === accountId; });
    const store = requestedStoreId
      ? ownedStores.find(function (item) { return item.id === requestedStoreId; })
      : ownedStores[0];
    if (requestedStoreId && !store) {
      throw new Error("That storefront could not be found in your vendor account.");
    }
    if (!store) {
      const design = changes.siteDesign && typeof changes.siteDesign === "object" ? changes.siteDesign : {};
      const timestamp = new Date().toISOString();
      const newStore = {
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
      if (!J.write(K.stores, J.getStores().concat([newStore]))) {
        throw new Error("Could not create your vendor storefront in this browser.");
      }
      await J.flush();
      return saveStore(newStore, changes, message, view || "store");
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
      renderOnlinePaymentOrders(user, root, true);
    } else if (view === "payments") {
      root.innerHTML = '<div class="panel-title-row"><div><span class="eyebrow">PAYMENT INFORMATION</span><h2>How vendor payments work</h2><p>Each store chooses its own customer payment method. You do not need to add bank or Paystack details to your customer profile.</p></div></div>' +
        '<section class="dashboard-subpanel"><h3>Payment options appear at checkout</h3><p>When you start an order, JOVAN creates a private order record and shows that vendor’s own Paystack payment link or bank transfer details. Payment instructions are not shown on public storefronts.</p><p class="form-hint">JOVAN does not process, hold, or independently verify vendor payments. Submit your payment reference so the vendor can review it. Check your own bank or Paystack account and contact the store if you need help.</p></section>' +
        '<section class="dashboard-subpanel" id="customer-payment-methods"><h3>Your saved payment accounts</h3><p role="status">Loading your private payment accounts…</p></section>';
      renderCustomerPaymentMethods(root);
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
      root.innerHTML = '<div class="panel-title-row"><div><h2>Stores you follow</h2><p>Get notified when your favorite vendors share an update.</p></div></div>' + (stores.length ? '<div class="dashboard-card-grid">' + stores.map(function (store) { return '<article class="mini-card"><h3>' + J.escapeHtml(store.name) + '</h3><p>' + J.escapeHtml(store.category) + '</p><a class="store-link" href="store.html?store=' + encodeURIComponent(store.id) + '">Explore store ↗</a></article>'; }).join("") + '</div>' : '<div class="empty-state"><strong>Your list is ready to grow.</strong>Follow a vendor from the marketplace to see them here.</div>');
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
      return '<div class="wishlist-row"><span><strong>' + J.escapeHtml(title) + '</strong><p>' + J.escapeHtml(store.name) + ' · ' + J.escapeHtml(price) + '</p></span><span class="wishlist-row-actions"><a class="store-link" href="store.html?store=' + encodeURIComponent(store.id) + '">View store ↗</a><button class="wishlist-item" type="button" data-wishlist-remove="' + J.escapeHtml(store.id) + '" data-item="' + J.escapeHtml(entry.itemId) + '">Remove</button></span></div>';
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
