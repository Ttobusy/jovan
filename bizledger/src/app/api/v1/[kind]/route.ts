import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { storeHoldsKey } from "@/lib/jovan-check";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST /api/v1/sales and POST /api/v1/expenses
 * POST /api/v1/cancel-sale and /cancel-expense, with the same external_id
 * POST /api/v1/products, a list of products from a connected shop
 * GET  /api/v1/check, to see whose books a key opens
 *
 * For a company's own website, till or other software. The key identifies the
 * business; `external_id` makes a repeated request safe.
 */
const KINDS: Record<string, string> = {
  sales: "sale",
  expenses: "expense",
  "cancel-sale": "cancel_sale",
  "cancel-expense": "cancel_expense",
};
const reply = (status: number, body: unknown) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

// Some software can only set a header of its own, so both forms are read.
const keyOf = (request: Request) => /^(?:Bearer\s+)?(bl_[\w-]{20,64})$/i.exec((request.headers.get("authorization") || request.headers.get("x-api-key") || "").trim())?.[1];
const hashOf = (key: string) => createHash("sha256").update(key).digest("hex");
const NO_KEY = { error: "Send your key as: Authorization: Bearer bl_… or X-API-Key: bl_…" };
const BAD_KEY = { error: "That key is not valid, or it was turned off." };

function database() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && anon ? createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

export async function GET(request: Request, { params }: { params: Promise<{ kind: string }> }) {
  if ((await params).kind !== "check") return reply(405, { error: "Send records with POST." });
  const key = keyOf(request);
  if (!key) return reply(401, NO_KEY);
  const db = database();
  if (!db) return reply(503, { error: "BizLedger is not configured yet." });
  const { data, error } = await db.rpc("api_check", { p_key_hash: hashOf(key) });
  if (!error) return reply(200, data);
  return /invalid api key/i.test(error.message) ? reply(401, BAD_KEY) : reply(503, { error: "BizLedger could not check the key. Try again." });
}

export async function POST(request: Request, { params }: { params: Promise<{ kind: string }> }) {
  const path = (await params).kind;
  const kind = KINDS[path];
  if (!kind && path !== "products" && path !== "store") return reply(404, { error: "Use /api/v1/sales, /api/v1/expenses, /api/v1/products, /api/v1/cancel-sale or /api/v1/cancel-expense." });

  const key = keyOf(request);
  if (!key) return reply(401, NO_KEY);

  const raw = await request.text();
  if (raw.length > 100_000) return reply(413, { error: "That request is too large." });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
  } catch {
    return reply(400, { error: "The request body is not valid JSON." });
  }
  const fail = (error: { code?: string; message: string }) => {
    if (/invalid api key/i.test(error.message)) return reply(401, BAD_KEY);
    if (error.code === "42501") return reply(403, { error: "This business can't take new records right now. Open BizLedger to see why." });
    // No database code means the request never got there, so it is worth repeating.
    if (!error.code) return reply(503, { error: "BizLedger is busy. Try again." });
    // Our own functions raise plain sentences (P0001). Anything else is a malformed value.
    return reply(422, { error: error.code === "P0001" ? error.message : "A value in the request is missing or in the wrong format." });
  };

  if (path === "store") {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return reply(503, { error: "BizLedger is not configured yet." });
    let real: boolean;
    try {
      real = await storeHoldsKey(String(body.id ?? ""), hashOf(key));
    } catch {
      return reply(503, { error: "JOVAN could not be asked about this store. Try again." });
    }
    if (!real) return reply(403, { error: "JOVAN has no store connected with this key." });
    const { data, error } = await createAdminClient().rpc("api_store", { p_key_hash: hashOf(key), p_store: { id: body.id, name: body.name, secret: body.secret } });
    return error ? fail(error) : reply(200, data);
  }

  if (path === "products") {
    const db = database();
    if (!db) return reply(503, { error: "BizLedger is not configured yet." });
    const { data, error } = await db.rpc("api_products", { p_key_hash: hashOf(key), p_items: body.items ?? null, p_disconnect: body.disconnect === true });
    return error ? fail(error) : reply(200, data);
  }

  const externalId = String(body.external_id ?? "").trim();
  if (!externalId) return reply(400, { error: "external_id is required. Use your own order or receipt number." });

  const db = database();
  if (!db) return reply(503, { error: "BizLedger is not configured yet." });

  const { data, error } = await db.rpc("api_ingest", {
    p_key_hash: hashOf(key),
    p_kind: kind,
    p_external_id: externalId,
    p_payload: body,
  });
  if (error) return fail(error);
  return reply((data as { duplicate?: boolean }).duplicate ? 200 : 201, data);
}
