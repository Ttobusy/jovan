"use strict";

const crypto = require("node:crypto");
const {
  authenticatedUser,
  createAdminClient,
  originAllowed,
  readBody,
  send,
  vendorMfaSatisfied,
} = require("../../lib/payments");

const STORAGE_BUCKETS = ["jovan-store-images", "jovan-verification-documents"];
const MAX_STORAGE_OBJECTS = 10000;

function pinHash(pin, salt) {
  return crypto.scryptSync(pin, salt, 64).toString("hex");
}

function createPinRecord(pin) {
  if (!/^\d{4}$/.test(String(pin || ""))) {
    throw Object.assign(new Error("Enter a 4-digit dashboard PIN."), { status: 400 });
  }
  const salt = crypto.randomBytes(16).toString("hex");
  return { pin_salt: salt, pin_hash: pinHash(String(pin), salt) };
}

function pinMatches(pin, record) {
  if (!record || !record.pin_salt || !record.pin_hash || !/^\d{4}$/.test(String(pin || ""))) return false;
  const expected = Buffer.from(record.pin_hash, "hex");
  const actual = Buffer.from(pinHash(String(pin), record.pin_salt), "hex");
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function dashboardPinMetadata(user) {
  return user && user.app_metadata && user.app_metadata.jovan_dashboard_pin_salt &&
    user.app_metadata.jovan_dashboard_pin_hash
    ? {
      pin_salt: user.app_metadata.jovan_dashboard_pin_salt,
      pin_hash: user.app_metadata.jovan_dashboard_pin_hash,
    }
    : null;
}

async function vendorPinStatus(user) {
  return Boolean(dashboardPinMetadata(user));
}

async function setVendorPin(admin, user, pin) {
  const record = createPinRecord(pin);
  const result = await admin.auth.admin.updateUserById(user.id, {
    app_metadata: Object.assign({}, user.app_metadata || {}, {
      jovan_dashboard_pin_salt: record.pin_salt,
      jovan_dashboard_pin_hash: record.pin_hash,
      jovan_dashboard_pin_updated_at: new Date().toISOString(),
    }),
  });
  if (result.error) throw Object.assign(new Error("Could not save your dashboard PIN."), { status: 503 });
  return true;
}

async function verifyVendorPin(user, pin) {
  return pinMatches(pin, dashboardPinMetadata(user));
}

function customerPaymentMethodView(row) {
  if (!row) return null;
  return {
    method: row.method,
    paystack_url: row.paystack_url || "",
    bank_name: row.bank_name || "",
    account_name: row.account_name || "",
    account_number: row.account_number || "",
    updated_at: row.updated_at,
  };
}

async function getCustomerPaymentMethod(admin, customerId) {
  const result = await admin.from("jovan_customer_payment_methods")
    .select("method,paystack_url,bank_name,account_name,account_number,updated_at")
    .eq("customer_id", customerId).maybeSingle();
  if (result.error) throw Object.assign(new Error("Could not load your saved payment method."), { status: 503 });
  return customerPaymentMethodView(result.data);
}

async function setCustomerPaymentMethod(admin, customerId, input) {
  const method = typeof input.method === "string" ? input.method : "";
  let record;
  if (method === "paystack") {
    const paystackUrl = typeof input.paystack_url === "string" ? input.paystack_url.trim() : "";
    let parsed;
    try { parsed = new URL(paystackUrl); } catch (_) { parsed = null; }
    if (!parsed || parsed.protocol !== "https:" || !/(^|\.)paystack\.com$/i.test(parsed.hostname) || paystackUrl.length > 500) {
      throw Object.assign(new Error("Enter a public HTTPS Paystack payment-page URL."), { status: 400 });
    }
    record = {
      customer_id: customerId,
      method: method,
      paystack_url: paystackUrl,
      bank_name: null,
      account_name: null,
      account_number: null,
      updated_at: new Date().toISOString(),
    };
  } else if (method === "direct_transfer") {
    const bankName = typeof input.bank_name === "string" ? input.bank_name.trim() : "";
    const accountName = typeof input.account_name === "string" ? input.account_name.trim() : "";
    const accountNumber = typeof input.account_number === "string" ? input.account_number.replace(/\s/g, "") : "";
    if (bankName.length < 2 || bankName.length > 120 ||
        accountName.length < 2 || accountName.length > 160 ||
        !/^\d{10}$/.test(accountNumber)) {
      throw Object.assign(new Error("Enter your bank name, account name, and 10-digit account number."), { status: 400 });
    }
    record = {
      customer_id: customerId,
      method: method,
      paystack_url: null,
      bank_name: bankName,
      account_name: accountName,
      account_number: accountNumber,
      updated_at: new Date().toISOString(),
    };
  } else {
    throw Object.assign(new Error("Choose a Paystack account or direct transfer account."), { status: 400 });
  }
  const result = await admin.from("jovan_customer_payment_methods")
    .upsert(record, { onConflict: "customer_id" })
    .select("method,paystack_url,bank_name,account_name,account_number,updated_at").single();
  if (result.error) throw Object.assign(new Error("Could not save your payment method."), { status: 503 });
  return customerPaymentMethodView(result.data);
}

async function verifyPassword(user, password) {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw Object.assign(new Error("Account security is not configured on the server."), { status: 503 });
  }

  let response;
  try {
    response = await fetch(url.replace(/\/+$/, "") + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { apikey: anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email: user.email, password: password }),
    });
  } catch (error) {
    throw Object.assign(new Error("Could not verify your password. Please try again."), { status: 503 });
  }

  if (response.status === 400 || response.status === 401) {
    throw Object.assign(new Error("The current password is incorrect."), { status: 401 });
  }
  if (!response.ok) {
    throw Object.assign(new Error("Could not verify your password. Please try again."), { status: 503 });
  }

  let result;
  try { result = await response.json(); } catch (error) {
    throw Object.assign(new Error("Could not verify your password. Please try again."), { status: 503 });
  }
  if (!result.user || result.user.id !== user.id) {
    throw Object.assign(new Error("The current password is incorrect."), { status: 401 });
  }
}

async function findOutstandingVendorOrders(admin, vendorId) {
  const [legacyUnsettled, externalUnsettled, disputes, unpaidPayouts] = await Promise.all([
    admin.from("jovan_payment_orders")
      .select("id")
      .eq("vendor_id", vendorId)
      .eq("payment_method", "jovan_paystack")
      .in("payment_status", ["pending", "refund_pending"]).limit(1),
    admin.from("jovan_payment_orders")
      .select("id")
      .eq("vendor_id", vendorId)
      .neq("payment_method", "jovan_paystack")
      .in("payment_status", ["pending", "refund_pending"])
      .not("vendor_payment_status", "in", "(vendor_confirmed,vendor_rejected)").limit(1),
    admin.from("jovan_payment_orders").select("id").eq("vendor_id", vendorId)
      .eq("payment_method", "jovan_paystack").eq("dispute_status", "open").limit(1),
    admin.from("jovan_payment_orders").select("id").eq("vendor_id", vendorId)
      .eq("payment_method", "jovan_paystack")
      .eq("payment_status", "paid").in("payout_status", ["pending", "processing", "failed"]).limit(1),
  ]);
  const failed = [legacyUnsettled, externalUnsettled, disputes, unpaidPayouts].find(function (result) { return result.error; });
  if (failed) {
    throw Object.assign(new Error("Could not check your outstanding orders. Your account was not deleted."), { status: 503 });
  }
  return (Array.isArray(legacyUnsettled.data) && legacyUnsettled.data.length > 0) ||
    (Array.isArray(externalUnsettled.data) && externalUnsettled.data.length > 0) ||
    (Array.isArray(disputes.data) && disputes.data.length > 0) ||
    (Array.isArray(unpaidPayouts.data) && unpaidPayouts.data.length > 0);
}

async function retireVendorStore(admin, vendorId, storeId) {
  if (!/^[a-zA-Z0-9_-]{1,120}$/.test(String(storeId || ""))) {
    throw Object.assign(new Error("Choose a valid storefront to delete."), { status: 400 });
  }
  const storeResult = await admin.from("jovan_public_stores")
    .select("store_id,owner_id,deleted_at")
    .eq("store_id", storeId).eq("owner_id", vendorId).maybeSingle();
  if (storeResult.error) {
    throw Object.assign(new Error("Could not verify this storefront. It was not deleted."), { status: 503 });
  }
  if (!storeResult.data) {
    throw Object.assign(new Error("This storefront is unavailable to your account."), { status: 404 });
  }
  if (storeResult.data.deleted_at) return { store_id: storeId, already_retired: true };

  const [legacyOutstanding, externalOutstanding] = await Promise.all([
    admin.from("jovan_payment_orders")
    .select("id")
    .eq("store_id", storeId).eq("vendor_id", vendorId)
    .eq("payment_method", "jovan_paystack")
    .or("payment_status.eq.pending,payment_status.eq.refund_pending,dispute_status.eq.open,payout_status.eq.processing,payout_status.eq.failed")
    .limit(1),
    admin.from("jovan_payment_orders")
    .select("id")
    .eq("store_id", storeId).eq("vendor_id", vendorId)
    .neq("payment_method", "jovan_paystack")
    .in("payment_status", ["pending", "refund_pending"])
    .not("vendor_payment_status", "in", "(vendor_confirmed,vendor_rejected)")
    .limit(1),
  ]);
  if (legacyOutstanding.error || externalOutstanding.error) {
    throw Object.assign(new Error("Could not check this storefront's outstanding orders. It was not deleted."), { status: 503 });
  }
  if ((legacyOutstanding.data || []).length || (externalOutstanding.data || []).length) {
    throw Object.assign(new Error("Resolve this storefront's pending payments, payouts, or disputes before deleting it."), { status: 409 });
  }

  const retired = await admin.from("jovan_public_stores")
    .update({ deleted_at: new Date().toISOString(), store_data: {} })
    .eq("store_id", storeId).eq("owner_id", vendorId).is("deleted_at", null)
    .select("store_id");
  if (retired.error || !(retired.data || []).some(function (row) { return row.store_id === storeId; })) {
    const message = retired.error && retired.error.message || "Could not retire this storefront.";
    throw Object.assign(new Error(message), { status: 503 });
  }

  const paymentDetails = await admin.from("jovan_store_payment_details")
    .delete().eq("store_id", storeId).eq("owner_id", vendorId);
  if (paymentDetails.error) {
    console.error("Could not remove retired storefront payment details:", paymentDetails.error.message);
  }

  for (const bucket of STORAGE_BUCKETS) {
    try {
      const paths = await listStorageObjects(admin, bucket, vendorId + "/" + storeId);
      for (let offset = 0; offset < paths.length; offset += 100) {
        const removed = await admin.storage.from(bucket).remove(paths.slice(offset, offset + 100));
        if (removed.error) throw removed.error;
      }
    } catch (error) {
      console.error("Could not remove retired storefront files:", error.message);
    }
  }
  return {
    store_id: storeId,
    already_retired: false,
  };
}

async function listStorageObjects(admin, bucket, root) {
  const paths = [];

  async function visit(folder) {
    for (let offset = 0; ; offset += 1000) {
      const result = await admin.storage.from(bucket).list(folder, { limit: 1000, offset: offset });
      if (result.error) {
        throw Object.assign(new Error("Could not securely remove account files. Your account was not deleted."), { status: 503 });
      }
      const entries = result.data || [];
      for (const entry of entries) {
        const path = folder + "/" + entry.name;
        if (entry.id || entry.metadata) {
          paths.push(path);
          if (paths.length > MAX_STORAGE_OBJECTS) {
            throw Object.assign(new Error("This account has too many stored files for automatic removal. Contact support to complete deletion."), { status: 409 });
          }
        } else {
          await visit(path);
        }
      }
      if (entries.length < 1000) break;
    }
  }

  await visit(root);
  return paths;
}

async function removeAccountFiles(admin, userId) {
  const failures = [];
  for (const bucket of STORAGE_BUCKETS) {
    let paths;
    try {
      paths = await listStorageObjects(admin, bucket, userId);
    } catch (error) {
      failures.push(error.message);
      continue;
    }
    for (let offset = 0; offset < paths.length; offset += 100) {
      const result = await admin.storage.from(bucket).remove(paths.slice(offset, offset + 100));
      if (result.error) {
        failures.push("Could not remove files from " + bucket + ".");
        break;
      }
    }
  }
  return failures;
}

function tokenAssuranceLevel(req) {
  const match = String(req.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
  const payload = match && String(match[1]).split(".")[1];
  if (!payload) throw Object.assign(new Error("Your session could not be verified. Sign in again."), { status: 401 });
  try {
    const claims = JSON.parse(Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    return typeof claims.aal === "string" ? claims.aal : "";
  } catch (error) {
    throw Object.assign(new Error("Your session could not be verified. Sign in again."), { status: 401 });
  }
}

async function authenticatedVendorForDeletion(req) {
  try {
    return await authenticatedUser(req, ["vendor"]);
  } catch (error) {
    if (Number(error && error.status) !== 403) throw error;
    const authenticated = await authenticatedUser(req, null);
    if (authenticated.role === "admin") throw error;

    const admin = createAdminClient();
    const ownedStores = await admin.from("jovan_public_stores")
      .select("store_id")
      .eq("owner_id", authenticated.user.id)
      .limit(1);
    if (ownedStores.error) {
      throw Object.assign(new Error("Could not verify the storefront linked to your account."), { status: 503 });
    }
    if (!Array.isArray(ownedStores.data) || ownedStores.data.length === 0) throw error;

    const accountResult = await admin.auth.admin.getUserById(authenticated.user.id);
    if (accountResult.error || !accountResult.data.user) {
      throw Object.assign(new Error("Could not verify vendor security settings."), { status: 503 });
    }
    if (!vendorMfaSatisfied(accountResult.data.user.factors || [], tokenAssuranceLevel(req))) {
      throw Object.assign(new Error("Complete two-factor sign-in to continue."), {
        status: 403,
        code: "mfa_required",
      });
    }
    return { user: authenticated.user, role: "vendor", admin: admin };
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST to delete your account." });
  try {
    if (!originAllowed(req)) return send(res, 403, { error: "This site is not allowed to delete accounts." });
    const input = readBody(req, 4000);
    const customerActions = ["get_customer_payment_method", "set_customer_payment_method"];
    if (customerActions.includes(input.action)) {
      const authenticated = await authenticatedUser(req, ["customer"]);
      const admin = createAdminClient();
      if (input.action === "get_customer_payment_method") {
        return send(res, 200, { method: await getCustomerPaymentMethod(admin, authenticated.user.id) });
      }
      return send(res, 200, {
        method: await setCustomerPaymentMethod(admin, authenticated.user.id, input),
      });
    }

    const vendorPinActions = ["get_dashboard_pin_status", "set_dashboard_pin", "verify_dashboard_pin"];
    if (vendorPinActions.includes(input.action)) {
      const authenticated = await authenticatedUser(req, null);
      const metadataRole = authenticated.user.user_metadata && authenticated.user.user_metadata.role;
      if (authenticated.role !== "vendor" && metadataRole !== "vendor") {
        throw Object.assign(new Error("Only a vendor can manage dashboard security."), { status: 403 });
      }
      const admin = createAdminClient();
      if (input.action === "get_dashboard_pin_status") {
        return send(res, 200, { configured: await vendorPinStatus(authenticated.user) });
      }
      if (input.action === "set_dashboard_pin") {
        await setVendorPin(admin, authenticated.user, input.pin);
        return send(res, 200, { configured: true });
      }
      const verified = await verifyVendorPin(authenticated.user, input.pin);
      if (!verified) throw Object.assign(new Error("That dashboard PIN is incorrect."), { status: 401 });
      return send(res, 200, { verified: true });
    }

    const authenticated = await authenticatedVendorForDeletion(req);
    const user = authenticated.user;
    const admin = authenticated.admin || createAdminClient();
    if (input.action === "delete_store") {
      const result = await retireVendorStore(admin, user.id, input.store_id);
      return send(res, 200, {
        success: true,
        message: result.already_retired ? "This storefront was already deleted." : "Your storefront was deleted.",
        store_id: result.store_id,
      });
    }
    if (input.confirmation !== "DELETE" || typeof input.password !== "string" ||
        input.password.length < 1 || input.password.length > 256) {
      return send(res, 400, { error: "Enter your current password and type DELETE to confirm." });
    }

    await verifyPassword(user, input.password);
    if (await findOutstandingVendorOrders(admin, user.id)) {
      return send(res, 409, {
        error: "Your account has a pending payment, payout, or dispute. Contact support to resolve it before deleting your account.",
      });
    }

    const activeStores = await admin.from("jovan_public_stores")
      .select("store_id").eq("owner_id", user.id).is("deleted_at", null);
    if (activeStores.error) {
      throw Object.assign(new Error("Could not load your storefronts. Your account was not deleted."), { status: 503 });
    }
    const retiredStoreIds = [];
    for (const store of activeStores.data || []) {
      const retired = await retireVendorStore(admin, user.id, store.store_id);
      retiredStoreIds.push(retired.store_id);
    }

    const cleanupWarnings = [];
    const paymentDetails = await admin.from("jovan_store_payment_details").delete().eq("owner_id", user.id);
    if (paymentDetails.error) cleanupWarnings.push("Private payment details could not be removed.");

    const payoutAccount = await admin.from("jovan_vendor_payout_accounts").delete().eq("vendor_id", user.id);
    if (payoutAccount.error) cleanupWarnings.push("Saved payout details could not be removed.");

    const paymentPlan = await admin.from("jovan_vendor_payment_plans").delete().eq("vendor_id", user.id);
    if (paymentPlan.error) cleanupWarnings.push("Vendor plan details could not be removed.");

    cleanupWarnings.push.apply(cleanupWarnings, await removeAccountFiles(admin, user.id));

    const remainingStores = await admin.from("jovan_public_stores").select("store_id")
      .eq("owner_id", user.id).is("deleted_at", null).limit(1);
    if (remainingStores.error || (remainingStores.data || []).length) {
      throw Object.assign(new Error("A storefront is still active. Your account was not deleted; retry or contact support."), { status: 409 });
    }

    const deleted = await admin.auth.admin.deleteUser(user.id);
    if (deleted.error) {
      console.error("Could not delete the JOVAN vendor account:", deleted.error.message);
      throw Object.assign(new Error("Your account could not be deleted. Your stores are retired; retry or contact support."), { status: 503 });
    }

    return send(res, 200, {
      success: true,
      account_deleted: true,
      message: "Your vendor account has been deleted.",
      retired_store_ids: retiredStoreIds,
      cleanup_warnings: cleanupWarnings,
    });
  } catch (error) {
    const status = Number(error && error.status) || 500;
    if (status >= 500) console.error("JOVAN account deletion failed:", error && error.message);
    return send(res, status, {
      error: status >= 500 && status !== 503
        ? "Account deletion could not be completed. Please try again or contact support."
        : error.message || "Account deletion could not be completed.",
      ...(error && error.code ? { code: error.code } : {}),
    });
  }
};

module.exports.verifyPassword = verifyPassword;
module.exports.findOutstandingVendorOrders = findOutstandingVendorOrders;
module.exports.retireVendorStore = retireVendorStore;
module.exports.createPinRecord = createPinRecord;
module.exports.pinMatches = pinMatches;
module.exports.dashboardPinMetadata = dashboardPinMetadata;
module.exports.customerPaymentMethodView = customerPaymentMethodView;
module.exports.setCustomerPaymentMethod = setCustomerPaymentMethod;
module.exports.listStorageObjects = listStorageObjects;
module.exports.authenticatedVendorForDeletion = authenticatedVendorForDeletion;
module.exports.tokenAssuranceLevel = tokenAssuranceLevel;
