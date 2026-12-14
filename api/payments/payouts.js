"use strict";

const {
  authenticatedUser,
  createAdminClient,
  fail,
  originAllowed,
  paystack,
  paymentsEnabled,
  readBody,
  send,
} = require("../../lib/payments");

module.exports = async function handler(req, res) {
  if (!originAllowed(req)) return send(res, 403, { error: "This site is not allowed to access payouts." });
  if (!paymentsEnabled()) return send(res, 503, { error: "Online payments are not enabled." });
  try {
    const { user, role } = await authenticatedUser(req, ["vendor"]);
    const admin = createAdminClient();
    if (req.method === "GET") {
      const [summaryResult, payoutsResult, accountResult, planResult] = await Promise.all([
        admin.rpc("jovan_vendor_payment_summary", { p_vendor_id: user.id }),
        admin.from("jovan_vendor_payouts")
          .select("id,order_id,amount_kobo,commission_kobo,provider_fee_kobo,status,reference,created_at,updated_at,failure_reason")
          .eq("vendor_id", user.id).order("created_at", { ascending: false }).limit(50),
        admin.from("jovan_vendor_payout_accounts")
          .select("bank_name,last_four,account_name")
          .eq("vendor_id", user.id).maybeSingle(),
        admin.from("jovan_vendor_payment_plans")
          .select("tier,trial_ends_at,expires_at,commission_rate_bps_override").eq("vendor_id", user.id).maybeSingle(),
      ]);
      if (summaryResult.error || payoutsResult.error || accountResult.error || planResult.error) {
        console.error("Could not load vendor payout data:", summaryResult.error || payoutsResult.error || accountResult.error || planResult.error);
        throw Object.assign(new Error("Could not load earnings and payout details."), { status: 503 });
      }
      const plan = planResult.data && (!planResult.data.expires_at || Date.parse(planResult.data.expires_at) > Date.now())
        ? planResult.data.tier : "free";
      const rateResult = await admin.from("jovan_vendor_commission_rates")
        .select("basis_points").eq("tier", plan).single();
      if (rateResult.error) throw Object.assign(new Error("Vendor commission settings are unavailable."), { status: 503 });
      const trialEndsAt = planResult.data && planResult.data.trial_ends_at || null;
      const trialActive = Boolean(trialEndsAt && Date.parse(trialEndsAt) > Date.now());
      const fixedRate = planResult.data && planResult.data.expires_at &&
        Date.parse(planResult.data.expires_at) > Date.now() &&
        Number.isInteger(planResult.data.commission_rate_bps_override)
        ? Number(planResult.data.commission_rate_bps_override) : null;
      const banks = await paystack("/bank?country=nigeria&currency=NGN&type=nuban");
      return send(res, 200, {
        plan,
        trial_ends_at: trialEndsAt,
        plan_expires_at: planResult.data && planResult.data.expires_at || null,
        trial_active: trialActive,
        fixed_plan_active: fixedRate === 0,
        commission_rate_bps: trialActive ? 0 : fixedRate === null ? Number(rateResult.data.basis_points) : fixedRate,
        metrics: summaryResult.data || {},
        account: accountResult.data ? {
          bank_name: accountResult.data.bank_name,
          account_name: accountResult.data.account_name,
          last_four: accountResult.data.last_four,
        } : null,
        banks: Array.isArray(banks) ? banks.map((bank) => ({ name: bank.name, code: bank.code })) : [],
        payouts: payoutsResult.data || [],
      });
    }

    if (req.method !== "POST") return send(res, 405, { error: "Use GET or POST to access payout settings." });
    const input = readBody(req, 4000);
    if (input.action !== "save_account") {
      throw Object.assign(new Error("This payout action is not supported."), { status: 400 });
    }
    const accountNumber = typeof input.account_number === "string" ? input.account_number.replace(/\s/g, "") : "";
    const bankCode = typeof input.bank_code === "string" ? input.bank_code.trim() : "";
    if (!/^\d{10}$/.test(accountNumber) || !/^[a-zA-Z0-9]{2,12}$/.test(bankCode)) {
      throw Object.assign(new Error("Choose a Nigerian bank and enter its 10-digit account number."), { status: 400 });
    }
    const resolved = await paystack(
      "/bank/resolve?account_number=" + encodeURIComponent(accountNumber) +
      "&bank_code=" + encodeURIComponent(bankCode)
    );
    if (!resolved.account_name || resolved.account_number !== accountNumber) {
      throw Object.assign(new Error("Paystack could not verify that bank account."), { status: 422 });
    }
    const recipient = await paystack("/transferrecipient", {
      method: "POST",
      body: {
        type: "nuban",
        name: String(resolved.account_name).slice(0, 160),
        account_number: accountNumber,
        bank_code: bankCode,
        currency: "NGN",
      },
    });
    const selectedBank = await paystack("/bank?country=nigeria&currency=NGN&type=nuban");
    const bank = Array.isArray(selectedBank)
      ? selectedBank.find((item) => String(item.code) === bankCode)
      : null;
    if (!bank) throw Object.assign(new Error("The selected bank is not available for Nigerian payouts."), { status: 422 });
    const saved = await admin.from("jovan_vendor_payout_accounts").upsert({
      vendor_id: user.id,
      bank_name: bank.name,
      account_name: String(resolved.account_name).slice(0, 160),
      last_four: accountNumber.slice(-4),
      recipient_code: recipient.recipient_code,
      updated_at: new Date().toISOString(),
    }, { onConflict: "vendor_id" });
    if (saved.error) {
      console.error("Could not save verified vendor payout account:", saved.error.message);
      throw Object.assign(new Error("Paystack verified the account, but JOVAN could not save the payout details."), { status: 503 });
    }
    return send(res, 200, {
      success: true,
      account: {
        bank_name: bank.name,
        account_name: String(resolved.account_name).slice(0, 160),
        last_four: accountNumber.slice(-4),
      },
    });
  } catch (error) {
    return fail(res, error);
  }
};
