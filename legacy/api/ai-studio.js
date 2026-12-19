"use strict";

const { createClient } = require("@supabase/supabase-js");
const { authenticatedUser } = require("../lib/payments");

const MAX_INPUT_LENGTH = 2400;
const MAX_TOKENS = 2400;
const AI_STUDIO_PRICE_KOBO = 950000;
const O_PAY_ACCOUNT_NUMBER = "8144438584";
const PAYMENT_REFERENCE_PATTERN = /^JVAI-[A-F0-9]{16}$/;
const TEMPLATE_IDS = new Set([
  "cake-studio", "fashion-label", "beauty-studio", "tech-shop", "home-living",
  "creative-services", "food-bakery", "jewellery", "wellness", "maker-market",
]);
const FONT_OPTIONS = new Set(["Fraunces", "DM Sans", "Manrope", "Georgia"]);
const TOOL_NAME = "return_ai_studio_result";

const DESIGN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "template", "brandName", "brandNameOptions", "tagline", "palette", "fonts",
    "heroHeading", "heroSubheading", "aboutStory", "logoDirection",
    "productDescriptions", "policies", "sections",
  ],
  properties: {
    template: { type: "string", enum: Array.from(TEMPLATE_IDS) },
    brandName: { type: "string", maxLength: 70 },
    brandNameOptions: {
      type: "array", minItems: 2, maxItems: 3,
      items: {
        type: "object", additionalProperties: false, required: ["name", "why"],
        properties: { name: { type: "string", maxLength: 50 }, why: { type: "string", maxLength: 120 } },
      },
    },
    tagline: { type: "string", maxLength: 100 },
    palette: {
      type: "object", additionalProperties: false, required: ["primary", "accent", "background", "ink"],
      properties: {
        primary: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
        accent: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
        background: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
        ink: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
      },
    },
    fonts: {
      type: "object", additionalProperties: false, required: ["display", "body"],
      properties: {
        display: { type: "string", enum: Array.from(FONT_OPTIONS) },
        body: { type: "string", enum: Array.from(FONT_OPTIONS) },
      },
    },
    heroHeading: { type: "string", maxLength: 100 },
    heroSubheading: { type: "string", maxLength: 240 },
    aboutStory: { type: "string", maxLength: 650 },
    logoDirection: { type: "string", maxLength: 220 },
    productDescriptions: {
      type: "array", minItems: 1, maxItems: 3,
      items: {
        type: "object", additionalProperties: false, required: ["name", "description"],
        properties: { name: { type: "string", maxLength: 70 }, description: { type: "string", maxLength: 300 } },
      },
    },
    policies: {
      type: "object", additionalProperties: false, required: ["delivery", "returns", "customOrders"],
      properties: {
        delivery: { type: "string", maxLength: 240 },
        returns: { type: "string", maxLength: 240 },
        customOrders: { type: "string", maxLength: 240 },
      },
    },
    sections: {
      type: "array", minItems: 2, maxItems: 4,
      items: {
        type: "object", additionalProperties: false, required: ["title", "description", "kind"],
        properties: {
          title: { type: "string", maxLength: 60 },
          description: { type: "string", maxLength: 280 },
          kind: { type: "string", enum: ["story", "collection", "services", "gallery", "contact"] },
        },
      },
    },
  },
};

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.end(JSON.stringify(body));
}

function readBody(req) {
  let body = req.body;
  if (Buffer.isBuffer(body)) body = body.toString("utf8");
  if (typeof body === "string") {
    if (Buffer.byteLength(body, "utf8") > 16000) throw Object.assign(new Error("Request is too large."), { status: 413 });
    try { body = JSON.parse(body); } catch (_) { throw Object.assign(new Error("Request body must be valid JSON."), { status: 400 }); }
  }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Buffer.byteLength(JSON.stringify(body), "utf8") > 16000) {
    throw Object.assign(new Error("Request body must be a small JSON object."), { status: 400 });
  }
  return body;
}

function plainText(value, maxLength, field) {
  if (typeof value !== "string") throw new Error("The AI response is missing " + field + ".");
  const result = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (!result || result.length > maxLength) throw new Error("The AI response contains invalid " + field + ".");
  return result;
}

function normalizeDesign(value, selectedTemplate) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("The AI returned an invalid storefront draft.");
  const template = selectedTemplate;
  const palette = value.palette || {};
  const fonts = value.fonts || {};
  const color = (key) => {
    const candidate = palette[key];
    if (typeof candidate !== "string" || !/^#[0-9a-fA-F]{6}$/.test(candidate)) {
      throw new Error("The AI returned an invalid brand color.");
    }
    return candidate.toLowerCase();
  };
  const options = Array.isArray(value.brandNameOptions) ? value.brandNameOptions.slice(0, 3) : [];
  const products = Array.isArray(value.productDescriptions) ? value.productDescriptions.slice(0, 3) : [];
  const sections = Array.isArray(value.sections) ? value.sections.slice(0, 4) : [];
  if (options.length < 2 || products.length < 1 || sections.length < 2) throw new Error("The AI response is missing storefront content.");
  return {
    template,
    brandName: plainText(value.brandName, 70, "brand name"),
    brandNameOptions: options.map((item) => ({
      name: plainText(item && item.name, 50, "brand name option"),
      why: plainText(item && item.why, 120, "brand name explanation"),
    })),
    tagline: plainText(value.tagline, 100, "tagline"),
    palette: { primary: color("primary"), accent: color("accent"), background: color("background"), ink: color("ink") },
    fonts: {
      display: FONT_OPTIONS.has(fonts.display) ? fonts.display : "Fraunces",
      body: FONT_OPTIONS.has(fonts.body) ? fonts.body : "DM Sans",
    },
    heroHeading: plainText(value.heroHeading, 100, "hero heading"),
    heroSubheading: plainText(value.heroSubheading, 240, "hero description"),
    aboutStory: plainText(value.aboutStory, 650, "About story"),
    logoDirection: plainText(value.logoDirection, 220, "logo direction"),
    productDescriptions: products.map((item) => ({
      name: plainText(item && item.name, 70, "product name"),
      description: plainText(item && item.description, 300, "product description"),
    })),
    policies: {
      delivery: plainText(value.policies && value.policies.delivery, 240, "delivery policy draft"),
      returns: plainText(value.policies && value.policies.returns, 240, "returns policy draft"),
      customOrders: plainText(value.policies && value.policies.customOrders, 240, "custom-order policy draft"),
    },
    sections: sections.map((item) => ({
      title: plainText(item && item.title, 60, "section title"),
      description: plainText(item && item.description, 280, "section description"),
      kind: ["story", "collection", "services", "gallery", "contact"].includes(item && item.kind) ? item.kind : "story",
    })),
  };
}

function toolFor(action) {
  if (action === "questions") {
    return {
      name: TOOL_NAME,
      description: "Return two or three concise, relevant follow-up questions for a vendor storefront brief.",
      input_schema: {
        type: "object",
        additionalProperties: false,
        required: ["questions"],
        properties: {
          questions: {
            type: "array", minItems: 2, maxItems: 3,
            items: {
              type: "object", additionalProperties: false, required: ["id", "question", "hint"],
              properties: {
                id: { type: "string", maxLength: 24 },
                question: { type: "string", maxLength: 180 },
                hint: { type: "string", maxLength: 100 },
              },
            },
          },
        },
      },
    };
  }
  if (action === "product_description") {
    return {
      name: TOOL_NAME,
      description: "Write grounded product copy based only on the supplied item details.",
      input_schema: {
        type: "object", additionalProperties: false,
        required: ["name", "shortDescription", "longDescription", "highlights"],
        properties: {
          name: { type: "string", maxLength: 70 },
          shortDescription: { type: "string", maxLength: 160 },
          longDescription: { type: "string", maxLength: 500 },
          highlights: { type: "array", minItems: 2, maxItems: 4, items: { type: "string", maxLength: 100 } },
        },
      },
    };
  }
  if (action === "social_caption") {
    return {
      name: TOOL_NAME,
      description: "Return concise, editable Instagram and WhatsApp captions based only on supplied facts.",
      input_schema: {
        type: "object", additionalProperties: false,
        required: ["instagram", "whatsapp"],
        properties: {
          instagram: { type: "string", maxLength: 500 },
          whatsapp: { type: "string", maxLength: 500 },
        },
      },
    };
  }
  return { name: TOOL_NAME, description: "Return a complete editable JOVAN storefront design as structured text.", input_schema: DESIGN_SCHEMA };
}

function systemPrompt(action) {
  const base = [
    "You are JOVAN AI Studio, a practical creative partner for independent African businesses.",
    "Use only facts provided by the vendor. Never invent awards, certifications, customer reviews, delivery times, prices, stock, ingredients, or business results.",
    "Write in clear, warm, confident English. Keep every claim easy for a vendor to verify.",
    "Return plain text fields only. Never return HTML, CSS, JavaScript, URLs, or executable code.",
    "Policies are drafts, not legal advice. Use cautious, editable suggestions and tell the vendor to replace any operational details they have not confirmed.",
  ];
  if (action === "questions") base.push("Ask two or three short questions that fill important gaps: audience, offer, tone, fulfillment, or a detail specific to the selected business. Do not ask for sensitive information.");
  if (action === "generate") base.push("Create a complete storefront concept. Offer three distinct but plausible brand directions; avoid claiming any name is legally available. Use neutral editable policy drafts without inventing specific delivery or refund promises. Product descriptions are examples, not evidence that these products exist.");
  if (action === "edit") base.push("Revise the supplied structured storefront to follow the vendor's requested change while preserving accurate facts and all required fields.");
  if (action === "product_description") base.push("Do not add ingredients, materials, dimensions, results, or guarantees that are not in the supplied item details.");
  if (action === "social_caption") base.push("Write one Instagram caption and one short WhatsApp caption. Do not invent a discount, price, deadline, or product availability.");
  return base.join(" ");
}

function supabaseAdmin() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw Object.assign(new Error("AI Studio service is not configured."), { status: 503 });
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

function usageResponse(data) {
  const usage = data && typeof data === "object" ? data : {};
  return {
    tier: ["free", "pro", "featured"].includes(usage.tier) ? usage.tier : "free",
    period: usage.period === "day" ? "day" : "month",
    used: Number.isInteger(usage.used) ? usage.used : 0,
    limit: Number.isInteger(usage.limit) ? usage.limit : null,
    remaining: Number.isInteger(usage.remaining) ? usage.remaining : null,
    resetsAt: usage.resetsAt || null,
  };
}

function allowedOrigins() {
  const site = process.env.JOVAN_SITE_URL || "https://jovanon.vercel.app";
  const origins = new Set([new URL(site).origin]);
  String(process.env.JOVAN_ALLOWED_ORIGINS || "").split(",").map((item) => item.trim()).filter(Boolean)
    .forEach((item) => origins.add(new URL(item).origin));
  return origins;
}

function validateAction(body) {
  const action = body.action;
  const paymentActions = [
    "payment_create", "payment_status", "payment_submit",
    "admin_payment_list", "admin_payment_confirm", "admin_payment_reject",
  ];
  if (!["usage", "questions", "generate", "edit", "product_description", "social_caption", ...paymentActions].includes(action)) {
    throw Object.assign(new Error("Choose a supported AI Studio action."), { status: 400 });
  }
  if (action === "payment_create" || action === "admin_payment_list") return { action };
  if (["payment_status", "payment_submit", "admin_payment_confirm", "admin_payment_reject"].includes(action)) {
    if (typeof body.reference !== "string" || !PAYMENT_REFERENCE_PATTERN.test(body.reference)) {
      throw Object.assign(new Error("Enter a valid AI Studio payment reference."), { status: 400 });
    }
    if (action === "payment_submit") {
      if (typeof body.transferReference !== "string") {
        throw Object.assign(new Error("Enter the transfer reference shown by your payment app."), { status: 400 });
      }
      const transferReference = body.transferReference.trim();
      if (transferReference.length < 3 || transferReference.length > 120 || /[\u0000-\u001f\u007f]/.test(transferReference)) {
        throw Object.assign(new Error("Transfer references must be 3 to 120 characters."), { status: 400 });
      }
      return { action, reference: body.reference, transferReference };
    }
    return { action, reference: body.reference };
  }
  if (action === "usage") return { action };
  const template = body.template;
  if (template && !TEMPLATE_IDS.has(template)) throw Object.assign(new Error("Choose a valid storefront template."), { status: 400 });
  const text = action === "edit" ? body.instruction
    : action === "product_description" ? body.itemDetails
    : action === "social_caption" ? body.captionDetails
    : body.prompt;
  if (typeof text !== "string" || !text.trim() || text.trim().length > MAX_INPUT_LENGTH) {
    throw Object.assign(new Error("Enter a request between 1 and 2,400 characters."), { status: 400 });
  }
  if ((action === "edit" || action === "generate") &&
      (!body.design || typeof body.design !== "object" || Array.isArray(body.design))) {
    throw Object.assign(new Error("A storefront brief is required."), { status: 400 });
  }
  if (action === "edit" && JSON.stringify(body.design).length > 12000) {
    throw Object.assign(new Error("The storefront draft is too large to edit."), { status: 413 });
  }
  return { action, template: template || "maker-market", text: text.trim() };
}

function paymentInstructions() {
  return {
    provider: "OPay",
    accountNumber: O_PAY_ACCOUNT_NUMBER,
    amountKobo: AI_STUDIO_PRICE_KOBO,
    currency: "NGN",
    term: "one month",
  };
}

function paymentRequestResponse(row) {
  if (!row || typeof row !== "object") return null;
  const amount = Number(row.amount_kobo);
  return {
    reference: row.reference,
    status: row.status,
    amountKobo: Number.isSafeInteger(amount) ? amount : null,
    createdAt: row.created_at || row.createdAt || null,
    submittedAt: row.submitted_at || row.submittedAt || null,
    reviewedAt: row.reviewed_at || row.reviewedAt || null,
    expiresAt: row.expires_at || row.expiresAt || null,
    transferReference: row.transfer_reference || row.transferReference || null,
    vendorEmail: row.vendor_email || row.vendorEmail || null,
  };
}

function makeUserMessage(body, action, template, text) {
  if (action === "questions") {
    return JSON.stringify({ businessBrief: text, selectedTemplate: template });
  }
  if (action === "generate") {
    return JSON.stringify({
      businessBrief: text,
      selectedTemplate: template,
      answers: Array.isArray(body.answers) ? body.answers.slice(0, 3).map((item) => ({
        question: String(item && item.question || "").slice(0, 180),
        answer: String(item && item.answer || "").slice(0, 300),
      })) : [],
      vendorStore: body.store && typeof body.store === "object" ? {
        name: String(body.store.name || "").slice(0, 70),
        category: String(body.store.category || "").slice(0, 60),
        description: String(body.store.description || "").slice(0, 350),
      } : null,
    });
  }
  if (action === "edit") {
    return JSON.stringify({
      selectedTemplate: template,
      instruction: text,
      currentDesign: body.design,
    });
  }
  if (action === "product_description") return JSON.stringify({ itemDetails: text });
  return JSON.stringify({ businessOrOffer: text });
}

function validateResult(action, value, template) {
  if (action === "questions") {
    if (!value || !Array.isArray(value.questions) || value.questions.length < 2 || value.questions.length > 3) {
      throw new Error("The AI returned an invalid set of questions.");
    }
    return { questions: value.questions.map((item, index) => ({
      id: String(item && item.id || "question-" + (index + 1)).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24),
      question: plainText(item && item.question, 180, "follow-up question"),
      hint: plainText(item && item.hint, 100, "question hint"),
    })) };
  }
  if (action === "generate" || action === "edit") return { design: normalizeDesign(value, template) };
  if (action === "product_description") {
    if (!value || !Array.isArray(value.highlights) || value.highlights.length < 2) throw new Error("The AI returned an invalid product description.");
    return {
      name: plainText(value.name, 70, "product name"),
      shortDescription: plainText(value.shortDescription, 160, "short product description"),
      longDescription: plainText(value.longDescription, 500, "product description"),
      highlights: value.highlights.slice(0, 4).map((item) => plainText(item, 100, "product highlight")),
    };
  }
  return {
    instagram: plainText(value && value.instagram, 500, "Instagram caption"),
    whatsapp: plainText(value && value.whatsapp, 500, "WhatsApp caption"),
  };
}

async function callAnthropic(action, body, template, text) {
  const key = process.env.ANTHROPIC_API_KEY;
  const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-20250514";
  const inputRate = Number(process.env.ANTHROPIC_INPUT_USD_PER_MILLION);
  const outputRate = Number(process.env.ANTHROPIC_OUTPUT_USD_PER_MILLION);
  if (!key || !Number.isFinite(inputRate) || inputRate < 0 ||
      !Number.isFinite(outputRate) || outputRate < 0) {
    throw Object.assign(new Error("AI Studio is not fully configured. Contact support."), { status: 503 });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  let response;
  try {
    response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: MAX_TOKENS,
        system: systemPrompt(action),
        tools: [toolFor(action)],
        tool_choice: { type: "tool", name: TOOL_NAME },
        messages: [{ role: "user", content: makeUserMessage(body, action, template, text) }],
      }),
    });
  } catch (error) {
    if (error && error.name === "AbortError") throw Object.assign(new Error("AI Studio took too long to respond. Try again."), { status: 504 });
    throw Object.assign(new Error("AI Studio could not reach its language service. Try again."), { status: 502 });
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) {
    console.error("Anthropic AI Studio request failed:", response.status);
    throw Object.assign(new Error("AI Studio could not complete that request. Try again shortly."), { status: 502 });
  }
  const result = await response.json();
  const toolUse = Array.isArray(result.content)
    ? result.content.find((item) => item && item.type === "tool_use" && item.name === TOOL_NAME)
    : null;
  if (!toolUse || !toolUse.input || typeof toolUse.input !== "object") {
    throw Object.assign(new Error("AI Studio received an incomplete response. Try again."), { status: 502 });
  }
  const inputTokens = Number(result.usage && result.usage.input_tokens) || 0;
  const outputTokens = Number(result.usage && result.usage.output_tokens) || 0;
  const costUsd = inputTokens * inputRate / 1000000 + outputTokens * outputRate / 1000000;
  return {
    result: validateResult(action, toolUse.input, template),
    model: String(result.model || model),
    inputTokens,
    outputTokens,
    costUsd,
  };
}

async function handler(req, res) {
  res.setHeader("Vary", "Origin");
  const origin = req.headers.origin;
  if (origin) {
    let allowed;
    try { allowed = allowedOrigins().has(new URL(origin).origin); } catch (_) { allowed = false; }
    if (!allowed) return send(res, 403, { error: "This site is not allowed to use AI Studio." });
    res.setHeader("Access-Control-Allow-Origin", origin);
  }
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }
  if (req.method !== "POST") return send(res, 405, { error: "Use POST for AI Studio requests." });

  let body;
  let request;
  try {
    body = readBody(req);
    request = validateAction(body);
  } catch (error) {
    return send(res, error.status || 400, { error: error.message || "Invalid AI Studio request." });
  }

  let admin;
  let user;
  let role;
  try {
    const adminAction = request.action.indexOf("admin_payment_") === 0;
    const authenticated = await authenticatedUser(req, adminAction ? ["admin"] : ["vendor"]);
    user = authenticated.user;
    role = authenticated.role;
    admin = supabaseAdmin();
  } catch (error) {
    console.error("Could not verify AI Studio account:", error.message);
    return send(res, error.status || 503, {
      error: error.status ? error.message : "AI Studio could not verify your account.",
      ...(error.code ? { code: error.code } : {}),
    });
  }
  if (request.action.indexOf("admin_payment_") === 0) {
    if (role !== "admin") return send(res, 403, { error: "Only an authorized administrator can review AI Studio payments." });
    if (request.action === "admin_payment_list") {
      const result = await admin.from("jovan_ai_studio_payment_requests")
        .select("reference,vendor_email,amount_kobo,status,transfer_reference,created_at,submitted_at")
        .eq("status", "submitted")
        .order("submitted_at", { ascending: true })
        .limit(100);
      if (result.error) {
        console.error("Could not load AI Studio payment requests:", result.error.message);
        return send(res, 503, { error: "AI Studio payment reviews are unavailable. Try again shortly." });
      }
      return send(res, 200, { payments: (result.data || []).map(paymentRequestResponse) });
    }
    const rpcName = request.action === "admin_payment_confirm"
      ? "jovan_ai_studio_confirm_payment"
      : "jovan_ai_studio_reject_payment";
    const result = await admin.rpc(rpcName, {
      p_reference: request.reference,
      p_admin_id: user.id,
    });
    if (result.error) {
      console.error("Could not review AI Studio payment:", result.error.message);
      return send(res, 503, { error: "The payment review could not be saved. Try again shortly." });
    }
    if (!result.data || result.data.updated !== true) {
      return send(res, 409, { error: "This payment is no longer awaiting review. Refresh the list." });
    }
    return send(res, 200, { payment: result.data });
  }
  if (!user.app_metadata || user.app_metadata.role !== "vendor") {
    return send(res, 403, { error: "AI Studio generation is available to vendor accounts." });
  }

  if (request.action === "payment_create") {
    const reference = "JVAI-" + require("crypto").randomBytes(8).toString("hex").toUpperCase();
    const result = await admin.rpc("jovan_ai_studio_create_payment_request", {
      p_vendor_id: user.id,
      p_vendor_email: user.email,
      p_reference: reference,
    });
    if (result.error) {
      console.error("Could not create AI Studio payment request:", result.error.message);
      return send(res, 503, { error: "A payment request could not be created. Try again shortly." });
    }
    const payment = result.data && result.data.request
      ? paymentRequestResponse(result.data.request)
      : null;
    return send(res, 200, {
      active: result.data && result.data.active === true,
      expiresAt: result.data && result.data.expiresAt || null,
      payment,
      paymentInstructions: paymentInstructions(),
    });
  }

  if (request.action === "payment_status") {
    const result = await admin.from("jovan_ai_studio_payment_requests")
      .select("reference,vendor_email,amount_kobo,status,transfer_reference,created_at,submitted_at,reviewed_at,expires_at")
      .eq("reference", request.reference)
      .eq("vendor_id", user.id)
      .maybeSingle();
    if (result.error) {
      console.error("Could not load AI Studio payment status:", result.error.message);
      return send(res, 503, { error: "Payment status is unavailable. Try again shortly." });
    }
    if (!result.data) return send(res, 404, { error: "That payment request was not found for your account." });
    return send(res, 200, {
      payment: paymentRequestResponse(result.data),
      paymentInstructions: paymentInstructions(),
    });
  }

  if (request.action === "payment_submit") {
    const result = await admin.rpc("jovan_ai_studio_submit_payment", {
      p_vendor_id: user.id,
      p_reference: request.reference,
      p_transfer_reference: request.transferReference,
    });
    if (result.error) {
      console.error("Could not submit AI Studio transfer reference:", result.error.message);
      return send(res, 503, { error: "The transfer reference could not be submitted. Try again shortly." });
    }
    if (!result.data || result.data.updated !== true) {
      if (result.data && result.data.reason === "transfer_reference_used") {
        return send(res, 409, { error: "That transfer reference has already been submitted. Check the reference and try again." });
      }
      return send(res, 409, { error: "This request can no longer accept a transfer reference. Refresh its status." });
    }
    return send(res, 200, {
      payment: paymentRequestResponse(result.data.payment),
      paymentInstructions: paymentInstructions(),
    });
  }

  if (request.action === "usage") {
    const usageResult = await admin.rpc("jovan_ai_studio_usage", { p_vendor_id: user.id });
    if (usageResult.error) {
      console.error("Could not read AI Studio usage:", usageResult.error.message);
      return send(res, 503, { error: "AI Studio usage is unavailable. Try again shortly." });
    }
    return send(res, 200, { usage: usageResponse(usageResult.data) });
  }

  const requestId = require("crypto").randomUUID();
  const reservation = await admin.rpc("jovan_ai_studio_reserve", {
    p_vendor_id: user.id,
    p_request_id: requestId,
    p_action: request.action,
  });
  if (reservation.error) {
    console.error("Could not reserve AI Studio generation:", reservation.error.message);
    return send(res, 503, { error: "AI Studio usage could not be checked. Try again shortly." });
  }
  const quota = reservation.data || {};
  if (quota.allowed !== true) {
    const currentUsage = await admin.rpc("jovan_ai_studio_usage", { p_vendor_id: user.id });
    const usage = currentUsage.error ? usageResponse(quota) : usageResponse(currentUsage.data);
    return send(res, quota.reason === "rate_limited" ? 429 : 402, {
      error: quota.reason === "rate_limited"
        ? "You are making requests too quickly. Wait a minute and try again."
        : quota.reason === "daily_limit"
          ? "You have used today's AI Studio allowance."
          : "You have used this month's AI Studio allowance.",
      quota: usage,
      upgradeUrl: "ai-studio-payment.html",
    });
  }

  try {
    const generated = await callAnthropic(request.action, body, request.template, request.text);
    const completion = await admin.rpc("jovan_ai_studio_complete", {
      p_request_id: requestId,
      p_model: generated.model,
      p_input_tokens: generated.inputTokens,
      p_output_tokens: generated.outputTokens,
      p_cost_usd: generated.costUsd,
    });
    if (completion.error || completion.data !== true) {
      console.error("Could not record completed AI Studio generation:", completion.error && completion.error.message);
      return send(res, 503, { error: "The result was generated but its usage could not be recorded. Please contact support before retrying." });
    }
    const usdToNgnRate = Number(process.env.JOVAN_USD_NGN_RATE);
    if (Number.isFinite(usdToNgnRate) && usdToNgnRate > 0) {
      const aiCostKobo = Math.round(generated.costUsd * usdToNgnRate * 100);
      if (!Number.isSafeInteger(aiCostKobo) || aiCostKobo < 0) {
        return send(res, 503, { error: "The AI cost could not be converted to NGN. Set a valid JOVAN_USD_NGN_RATE before recording platform profit." });
      }
      const costSaved = await admin.from("jovan_ai_studio_events")
        .update({ cost_ngn_kobo: aiCostKobo })
        .eq("request_id", requestId).eq("vendor_id", user.id).eq("status", "completed")
        .select("request_id").maybeSingle();
      if (costSaved.error || !costSaved.data) {
        console.error("Could not save NGN AI cost:", costSaved.error && costSaved.error.message);
        return send(res, 503, { error: "The AI result is complete but its NGN platform cost could not be recorded. Check JOVAN's analytics migration before retrying." });
      }
      if (aiCostKobo > 0) {
        const ledger = await admin.from("jovan_financial_ledger").insert({
          source_key: "ai-cost:" + requestId,
          source_type: "ai_cost",
          vendor_id: user.id,
          amount_kobo: -aiCostKobo,
          occurred_at: new Date().toISOString(),
          metadata: { rate_ngn_per_usd: usdToNgnRate },
        });
        if (ledger.error && ledger.error.code !== "23505") {
          console.error("Could not record AI cost in financial ledger:", ledger.error.message);
          return send(res, 503, { error: "The AI result is complete but its financial ledger entry failed. Reconcile platform costs before retrying." });
        }
      }
    }
    const usageResult = await admin.rpc("jovan_ai_studio_usage", { p_vendor_id: user.id });
    const usage = usageResult.error
      ? usageResponse({ tier: quota.tier, used: quota.used, limit: quota.limit, remaining: quota.limit == null ? null : Math.max(quota.limit - quota.used, 0) })
      : usageResponse(usageResult.data);
    return send(res, 200, { ...generated.result, usage });
  } catch (error) {
    const failed = await admin.rpc("jovan_ai_studio_fail", { p_request_id: requestId });
    if (failed.error) console.error("Could not release failed AI Studio generation:", failed.error.message);
    console.error("AI Studio request failed:", error.message);
    return send(res, error.status || 502, { error: error.message || "AI Studio could not complete that request." });
  }
}

module.exports = handler;
module.exports._test = { readBody, validateAction, normalizeDesign, validateResult, usageResponse, paymentInstructions, paymentRequestResponse };
