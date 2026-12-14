"use strict";

const {
  authenticatedUser,
  createAdminClient,
  fail,
  originAllowed,
  readBody,
  send,
} = require("../../lib/payments");

const BUCKET = "jovan-verification-documents";

module.exports = async function handler(req, res) {
  if (!originAllowed(req)) return send(res, 403, { error: "This site is not allowed to access trust administration." });
  try {
    const { user } = await authenticatedUser(req, ["admin"]);
    const admin = createAdminClient();
    if (req.method === "GET") {
      const [verifications, reports, moderated, moderatedReviews, badges] = await Promise.all([
        admin.from("jovan_vendor_verification_requests")
          .select("id,vendor_id,business_name,phone,address,document_path,document_type,status,reviewer_note,submitted_at,phone_fingerprint")
          .eq("status", "pending").order("submitted_at", { ascending: true }).limit(200),
        admin.from("jovan_trust_reports")
          .select("id,reporter_id,target_type,target_id,target_store_id,reason,status,created_at")
          .eq("status", "open").order("created_at", { ascending: true }).limit(200),
        admin.from("jovan_product_moderation").select("store_id,product_id,status")
          .eq("status", "hidden").limit(500),
        admin.from("jovan_store_reviews").select("id,status")
          .eq("status", "hidden").limit(500),
        admin.from("jovan_vendor_public_badges").select("vendor_id,tier,updated_at")
          .order("updated_at", { ascending: false }).limit(500),
      ]);
      if (verifications.error || reports.error || moderated.error || moderatedReviews.error || badges.error) throw Object.assign(new Error("Could not load trust review queues."), { status: 503 });
      const fingerprints = Array.from(new Set((verifications.data || []).map((item) => item.phone_fingerprint)));
      const duplicateLookup = fingerprints.length
        ? await admin.from("jovan_vendor_verification_requests")
          .select("vendor_id,phone_fingerprint").in("phone_fingerprint", fingerprints).limit(1000)
        : { data: [], error: null };
      if (duplicateLookup.error) throw Object.assign(new Error("Could not check for duplicate verification contact details."), { status: 503 });
      const results = await Promise.all((verifications.data || []).map(async (item) => {
        const signed = await admin.storage.from(BUCKET).createSignedUrl(item.document_path, 120);
        if (signed.error) throw Object.assign(new Error("A verification document could not be signed for safe review."), { status: 503 });
        return Object.assign({}, item, { document_url: signed.data.signedUrl });
      }));
      const phoneCounts = new Map();
      (duplicateLookup.data || []).forEach((item) => phoneCounts.set(item.phone_fingerprint, (phoneCounts.get(item.phone_fingerprint) || 0) + 1));
      results.forEach((item) => { item.duplicate_phone_flag = (phoneCounts.get(item.phone_fingerprint) || 0) > 1; delete item.phone_fingerprint; });
      return send(res, 200, { verifications: results, reports: reports.data || [], moderated: moderated.data || [], moderated_reviews: moderatedReviews.data || [], badges: badges.data || [] });
    }
    if (req.method !== "POST") return send(res, 405, { error: "Use GET or POST to manage trust reviews." });
    const input = readBody(req, 4000);
    if (input.action === "verification") {
      const id = typeof input.request_id === "string" ? input.request_id : "";
      const status = String(input.status || "");
      const note = typeof input.note === "string" ? input.note.trim() : "";
      if (!/^[0-9a-f-]{36}$/i.test(id) || !["approved", "rejected"].includes(status) || note.length > 1000) {
        throw Object.assign(new Error("Choose a verification request and a valid decision."), { status: 400 });
      }
      const changed = await admin.from("jovan_vendor_verification_requests")
        .update({ status: status, reviewer_id: user.id, reviewer_note: note, reviewed_at: new Date().toISOString() })
        .eq("id", id).eq("status", "pending").select("vendor_id").maybeSingle();
      if (changed.error) throw Object.assign(new Error("Could not update this verification request."), { status: 503 });
      if (!changed.data) throw Object.assign(new Error("This request is no longer awaiting review."), { status: 409 });
      const badge = await admin.from("jovan_vendor_public_badges").upsert({
        vendor_id: changed.data.vendor_id,
        tier: status === "approved" ? "verified" : "basic",
        updated_at: new Date().toISOString(),
      }, { onConflict: "vendor_id" });
      if (badge.error) throw Object.assign(new Error("The decision was saved, but the public badge could not be updated."), { status: 503 });
      return send(res, 200, { success: true });
    }
    if (input.action === "report") {
      if (typeof input.report_id !== "string" || !/^[0-9a-f-]{36}$/i.test(input.report_id) ||
          !["resolved", "dismissed"].includes(input.status)) {
        throw Object.assign(new Error("Choose a valid report and resolution."), { status: 400 });
      }
      const updated = await admin.from("jovan_trust_reports")
        .update({ status: input.status, reviewer_id: user.id, reviewed_at: new Date().toISOString() })
        .eq("id", input.report_id).eq("status", "open").select("id").maybeSingle();
      if (updated.error) throw Object.assign(new Error("Could not resolve this report."), { status: 503 });
      if (!updated.data) throw Object.assign(new Error("This report is no longer open."), { status: 409 });
      return send(res, 200, { success: true });
    }
    if (input.action === "moderate_product") {
      const storeId = typeof input.store_id === "string" ? input.store_id : "";
      const productId = typeof input.product_id === "string" ? input.product_id : "";
      const status = String(input.status || "");
      const note = typeof input.note === "string" ? input.note.trim() : "";
      if (!/^[a-zA-Z0-9_-]{1,120}$/.test(storeId) ||
          !/^[a-zA-Z0-9_-]{1,120}$/.test(productId) ||
          !["hidden", "visible"].includes(status) || note.length > 1000) {
        throw Object.assign(new Error("Choose a valid store listing and moderation status."), { status: 400 });
      }
      const store = await admin.from("jovan_public_stores").select("store_data")
        .eq("store_id", storeId).maybeSingle();
      if (store.error) throw Object.assign(new Error("Could not verify the listing's store."), { status: 503 });
      const items = [].concat(
        Array.isArray(store.data && store.data.store_data && store.data.store_data.products)
          ? store.data.store_data.products : [],
        Array.isArray(store.data && store.data.store_data && store.data.store_data.portfolio)
          ? store.data.store_data.portfolio : []
      );
      if (!items.some((item) => item && item.id === productId)) {
        throw Object.assign(new Error("This listing is no longer available for moderation."), { status: 404 });
      }
      const result = await admin.from("jovan_product_moderation").upsert({
        store_id: storeId, product_id: productId, status: status,
        reviewer_id: user.id, note: note, updated_at: new Date().toISOString(),
      }, { onConflict: "store_id,product_id" });
      if (result.error) throw Object.assign(new Error("Could not update listing moderation."), { status: 503 });
      return send(res, 200, { success: true, status: status });
    }
    if (input.action === "badge") {
      const vendorId = typeof input.vendor_id === "string" ? input.vendor_id : "";
      const tier = String(input.tier || "");
      if (!/^[0-9a-f-]{36}$/i.test(vendorId) || !["basic", "verified", "trusted"].includes(tier)) {
        throw Object.assign(new Error("Choose a vendor and a valid badge tier."), { status: 400 });
      }
      if (tier !== "basic") {
        const verification = await admin.from("jovan_vendor_verification_requests")
          .select("status").eq("vendor_id", vendorId).maybeSingle();
        if (verification.error) throw Object.assign(new Error("Could not verify the vendor's review status."), { status: 503 });
        if (!verification.data || verification.data.status !== "approved") {
          throw Object.assign(new Error("A vendor must pass verification before receiving a verified or trusted badge."), { status: 409 });
        }
      }
      const result = await admin.from("jovan_vendor_public_badges").upsert({
        vendor_id: vendorId, tier: tier, updated_at: new Date().toISOString(),
      }, { onConflict: "vendor_id" });
      if (result.error) throw Object.assign(new Error("Could not update this public badge."), { status: 503 });
      return send(res, 200, { success: true, tier: tier });
    }
    if (input.action === "moderate_review") {
      const reviewId = typeof input.review_id === "string" ? input.review_id : "";
      const status = String(input.status || "");
      if (!/^[0-9a-f-]{36}$/i.test(reviewId) || !["hidden", "published"].includes(status)) {
        throw Object.assign(new Error("Choose a valid review and moderation status."), { status: 400 });
      }
      const updated = await admin.from("jovan_store_reviews")
        .update({ status: status, updated_at: new Date().toISOString() })
        .eq("id", reviewId).select("id,status").maybeSingle();
      if (updated.error) throw Object.assign(new Error("Could not update review moderation."), { status: 503 });
      if (!updated.data) throw Object.assign(new Error("This review was not found."), { status: 404 });
      return send(res, 200, { success: true, status: updated.data.status });
    }
    throw Object.assign(new Error("Choose a supported trust review action."), { status: 400 });
  } catch (error) {
    return fail(res, error);
  }
};
