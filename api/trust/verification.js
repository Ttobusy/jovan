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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EXTENSIONS = new Set(["pdf", "jpg", "jpeg", "png", "webp"]);

module.exports = async function handler(req, res) {
  if (!originAllowed(req)) return send(res, 403, { error: "This site is not allowed to access verification." });
  try {
    const { user } = await authenticatedUser(req, ["vendor"]);
    const admin = createAdminClient();
    if (req.method === "GET") {
      const result = await admin.from("jovan_vendor_verification_requests")
        .select("id,business_name,phone,address,document_type,status,reviewer_note,submitted_at,reviewed_at")
        .eq("vendor_id", user.id).maybeSingle();
      if (result.error) throw Object.assign(new Error("Could not load verification status."), { status: 503 });
      const badge = await admin.from("jovan_vendor_public_badges").select("tier").eq("vendor_id", user.id).maybeSingle();
      if (badge.error) throw Object.assign(new Error("Could not load vendor trust badge."), { status: 503 });
      return send(res, 200, { request: result.data || null, tier: badge.data && badge.data.tier || "basic" });
    }
    if (req.method !== "POST") return send(res, 405, { error: "Use GET or POST to manage verification." });
    const input = readBody(req, 5000);
    if (input.action === "upload_url") {
      const extension = String(input.extension || "").toLowerCase();
      if (!EXTENSIONS.has(extension)) throw Object.assign(new Error("Upload a PDF, JPG, PNG, or WebP document."), { status: 400 });
      const cleanup = await admin.from("jovan_verification_upload_sessions").delete().eq("vendor_id", user.id)
        .lt("expires_at", new Date().toISOString());
      if (cleanup.error) throw Object.assign(new Error("Could not clear expired document upload sessions."), { status: 503 });
      const recent = await admin.from("jovan_verification_upload_sessions")
        .select("path", { count: "exact", head: true })
        .eq("vendor_id", user.id).gt("created_at", new Date(Date.now() - 15 * 60 * 1000).toISOString());
      if (recent.error) throw Object.assign(new Error("Could not check the secure upload limit."), { status: 503 });
      if ((recent.count || 0) >= 5) throw Object.assign(new Error("You have reached the document upload limit. Try again in 15 minutes."), { status: 429 });
      const path = user.id + "/" + require("crypto").randomUUID() + "." + extension;
      const upload = await admin.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: false });
      if (upload.error) throw Object.assign(new Error("Could not prepare a secure document upload. Check that SUPABASE_TRUST.sql has been applied."), { status: 503 });
      const session = await admin.from("jovan_verification_upload_sessions").insert({
        path: path,
        vendor_id: user.id,
        expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      });
      if (session.error) throw Object.assign(new Error("Could not reserve the secure upload session."), { status: 503 });
      return send(res, 200, { path: upload.data.path, token: upload.data.token, bucket: BUCKET });
    }

    const businessName = typeof input.business_name === "string" ? input.business_name.trim() : "";
    const phone = typeof input.phone === "string" ? input.phone.trim() : "";
    const normalizedPhone = phone.replace(/[\s()-]/g, "");
    const address = typeof input.address === "string" ? input.address.trim() : "";
    const documentType = String(input.document_type || "");
    const documentPath = typeof input.document_path === "string" ? input.document_path : "";
    const pathMatch = new RegExp("^" + user.id + "/[0-9a-f-]{36}\\.(pdf|jpg|jpeg|png|webp)$", "i").exec(documentPath);
    if (businessName.length < 2 || businessName.length > 100 ||
        !/^\+?[0-9]{8,15}$/.test(normalizedPhone) ||
        address.length < 5 || address.length > 300 ||
        !["identity", "business"].includes(documentType) || !pathMatch) {
      throw Object.assign(new Error("Enter valid business details and upload an identity or business document."), { status: 400 });
    }
    const normalizedName = pathMatch[1].toLowerCase();
    const listed = await admin.storage.from(BUCKET).list(user.id, { search: documentPath.split("/")[1] });
    if (listed.error || !(listed.data || []).some((file) => file.name === documentPath.split("/")[1])) {
      throw Object.assign(new Error("The document upload could not be verified. Upload it again and retry."), { status: 400 });
    }
    if (!EXTENSIONS.has(normalizedName)) throw Object.assign(new Error("The uploaded document type is not supported."), { status: 400 });
    const fingerprint = require("crypto").createHash("sha256")
      .update(normalizedPhone, "utf8").digest("hex");
    const uploadSession = await admin.from("jovan_verification_upload_sessions")
      .delete().eq("vendor_id", user.id).eq("path", documentPath).gt("expires_at", new Date().toISOString())
      .select("path").maybeSingle();
    if (uploadSession.error) throw Object.assign(new Error("Could not validate the document upload session."), { status: 503 });
    if (!uploadSession.data) throw Object.assign(new Error("The document upload session expired. Upload the document again."), { status: 400 });
    const saved = await admin.from("jovan_vendor_verification_requests").upsert({
      vendor_id: user.id,
      business_name: businessName,
      phone: normalizedPhone,
      address: address,
      document_path: documentPath,
      document_type: documentType,
      phone_fingerprint: fingerprint,
      status: "pending",
      reviewer_id: null,
      reviewer_note: "",
      reviewed_at: null,
      submitted_at: new Date().toISOString(),
    }, { onConflict: "vendor_id" }).select("id,status,submitted_at").single();
    if (saved.error) throw Object.assign(new Error("Could not submit the vendor verification request."), { status: 503 });
    return send(res, 201, { request: saved.data });
  } catch (error) {
    return fail(res, error);
  }
};
