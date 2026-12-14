"use strict";

const {
  authenticatedUser,
  createAdminClient,
  fail,
  originAllowed,
  readBody,
  send,
} = require("../../lib/payments");
const { validDateString } = require("../../lib/analytics-range");

const CATEGORIES = new Set(["hosting", "marketing", "support", "operations", "other"]);

module.exports = async function handler(req, res) {
  if (!originAllowed(req)) return send(res, 403, { error: "This site is not allowed to manage platform costs." });
  try {
    const { user } = await authenticatedUser(req, ["admin"]);
    const admin = createAdminClient();
    if (req.method === "GET") {
      const from = String(req.query && req.query.from || "");
      const to = String(req.query && req.query.to || "");
      if (!validDateString(from) || !validDateString(to) || from > to) {
        throw Object.assign(new Error("Choose valid platform-cost dates."), { status: 400 });
      }
      const result = await admin.from("jovan_platform_costs")
        .select("id,amount_kobo,category,note,incurred_on,voided_at,created_at")
        .is("voided_at", null).gte("incurred_on", from).lte("incurred_on", to)
        .order("incurred_on", { ascending: false }).limit(500);
      if (result.error) throw Object.assign(new Error("Could not load platform costs."), { status: 503 });
      return send(res, 200, { costs: result.data || [] });
    }
    if (req.method !== "POST") return send(res, 405, { error: "Use GET or POST to manage platform costs." });
    const input = readBody(req, 4000);
    if (input.action === "void") {
      if (typeof input.cost_id !== "string" || !/^[0-9a-f-]{36}$/i.test(input.cost_id)) {
        throw Object.assign(new Error("Choose a valid cost record."), { status: 400 });
      }
      const updated = await admin.from("jovan_platform_costs")
        .update({ voided_at: new Date().toISOString() })
        .eq("id", input.cost_id).is("voided_at", null).select("id").maybeSingle();
      if (updated.error) throw Object.assign(new Error("Could not void this platform cost."), { status: 503 });
      if (!updated.data) throw Object.assign(new Error("Cost not found or already voided."), { status: 404 });
      return send(res, 200, { success: true });
    }
    const amount = Number(input.amount_kobo);
    const category = String(input.category || "");
    const incurredOn = String(input.incurred_on || "");
    const note = typeof input.note === "string" ? input.note.trim() : "";
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 10000000000000 ||
        !CATEGORIES.has(category) || !validDateString(incurredOn) || note.length > 500) {
      throw Object.assign(new Error("Enter an amount, category, valid date, and optional short note."), { status: 400 });
    }
    const saved = await admin.from("jovan_platform_costs").insert({
      amount_kobo: amount,
      category: category,
      note: note,
      incurred_on: incurredOn,
      created_by: user.id,
    }).select("id,amount_kobo,category,note,incurred_on,voided_at").single();
    if (saved.error) throw Object.assign(new Error("Could not save this platform cost."), { status: 503 });
    return send(res, 201, { cost: saved.data });
  } catch (error) {
    return fail(res, error);
  }
};
