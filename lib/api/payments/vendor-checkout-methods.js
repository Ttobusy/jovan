"use strict";

const {
  authenticatedUser,
  createAdminClient,
  fail,
  originAllowed,
  readBody,
  send,
} = require("../../payments");
const { safePaystackCheckoutUrl } = require("../../payment-utils");

function boundedText(value, minimum, maximum) {
  if (typeof value !== "string") return "";
  const text = value.trim();
  return text.length >= minimum && text.length <= maximum ? text : "";
}

module.exports = async function handler(req, res) {
  if (!originAllowed(req)) return send(res, 403, { error: "This site is not allowed to access vendor payment methods." });
  try {
    const admin = createAdminClient();
    if (req.method === "GET" && req.query && req.query.store_id) {
      const storeId = String(req.query.store_id);
      if (!/^[a-zA-Z0-9_-]{1,120}$/.test(storeId)) {
        throw Object.assign(new Error("Choose a valid store."), { status: 400 });
      }
      const store = await admin.from("jovan_public_stores")
        .select("store_id,owner_id").eq("store_id", storeId).is("deleted_at", null).maybeSingle();
      if (store.error) throw Object.assign(new Error("Could not check this store's payment option."), { status: 503 });
      if (!store.data || !store.data.owner_id) throw Object.assign(new Error("This store is unavailable."), { status: 404 });
      const result = await admin.from("jovan_vendor_checkout_methods")
        .select("method").eq("vendor_id", store.data.owner_id).maybeSingle();
      if (result.error) throw Object.assign(new Error("Could not check this store's payment option."), { status: 503 });
      return send(res, 200, {
        configured: Boolean(result.data),
        method: result.data && result.data.method || null,
      });
    }

    const { user, role } = await authenticatedUser(req, ["vendor"]);
    if (req.method === "GET") {
      const result = await admin.from("jovan_vendor_checkout_methods")
        .select("method,paystack_url,bank_name,account_name,account_number,updated_at")
        .eq("vendor_id", user.id).maybeSingle();
      if (result.error) throw Object.assign(new Error("Could not load your customer payment method."), { status: 503 });
      return send(res, 200, { method: result.data || null });
    }
    if (req.method !== "POST") return send(res, 405, { error: "Use GET or POST to manage vendor payment methods." });
    if (role !== "vendor") throw Object.assign(new Error("Only a vendor can change customer payment methods."), { status: 403 });

    const input = readBody(req, 4000);
    const method = typeof input.method === "string" ? input.method : "";
    let values;
    if (method === "vendor_paystack_link") {
      const paymentUrl = typeof input.paystack_url === "string" ? input.paystack_url.trim() : "";
      if (!safePaystackCheckoutUrl(paymentUrl) || paymentUrl.length > 500) {
        throw Object.assign(new Error("Enter a secure Paystack payment link hosted on a paystack.com domain."), { status: 400 });
      }
      values = {
        vendor_id: user.id,
        method: method,
        paystack_url: paymentUrl,
        bank_name: null,
        account_name: null,
        account_number: null,
        updated_at: new Date().toISOString(),
      };
    } else if (method === "bank_transfer") {
      const bankName = boundedText(input.bank_name, 2, 120);
      const accountName = boundedText(input.account_name, 2, 160);
      const accountNumber = typeof input.account_number === "string" ? input.account_number.replace(/\s/g, "") : "";
      if (!bankName || !accountName || !/^\d{10}$/.test(accountNumber)) {
        throw Object.assign(new Error("Enter the bank name, account name, and a valid 10-digit account number."), { status: 400 });
      }
      values = {
        vendor_id: user.id,
        method: method,
        paystack_url: null,
        bank_name: bankName,
        account_name: accountName,
        account_number: accountNumber,
        updated_at: new Date().toISOString(),
      };
    } else {
      throw Object.assign(new Error("Choose a Paystack payment link or direct bank transfer."), { status: 400 });
    }

    const saved = await admin.from("jovan_vendor_checkout_methods")
      .upsert(values, { onConflict: "vendor_id" })
      .select("method,paystack_url,bank_name,account_name,account_number,updated_at").single();
    if (saved.error) throw Object.assign(new Error("Could not save your customer payment method."), { status: 503 });
    return send(res, 200, { method: saved.data });
  } catch (error) {
    return fail(res, error);
  }
};

module.exports._test = { boundedText, safePaystackCheckoutUrl };
