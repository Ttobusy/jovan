import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

/**
 * POST /api/v1/sales and POST /api/v1/expenses
 *
 * For a company's own website, till or other software. The key identifies the
 * business; `external_id` makes a repeated request safe.
 */
const KINDS: Record<string, string> = { sales: "sale", expenses: "expense" };
const reply = (status: number, body: unknown) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function POST(request: Request, { params }: { params: Promise<{ kind: string }> }) {
  const kind = KINDS[(await params).kind];
  if (!kind) return reply(404, { error: "Use /api/v1/sales or /api/v1/expenses." });

  const key = /^Bearer\s+(bl_[\w-]{20,64})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!key) return reply(401, { error: "Send your key as: Authorization: Bearer bl_…" });

  const raw = await request.text();
  if (raw.length > 100_000) return reply(413, { error: "That request is too large." });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
  } catch {
    return reply(400, { error: "The request body is not valid JSON." });
  }
  const externalId = String(body.external_id ?? "").trim();
  if (!externalId) return reply(400, { error: "external_id is required. Use your own order or receipt number." });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return reply(503, { error: "BizLedger is not configured yet." });

  const db = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.rpc("api_ingest", {
    p_key_hash: createHash("sha256").update(key).digest("hex"),
    p_kind: kind,
    p_external_id: externalId,
    p_payload: body,
  });
  if (error) {
    if (/invalid api key/i.test(error.message)) return reply(401, { error: "That key is not valid, or it was turned off." });
    // Our own functions raise plain sentences (P0001). Anything else is a malformed value.
    return reply(422, { error: error.code === "P0001" ? error.message : "A value in the request is missing or in the wrong format." });
  }
  return reply((data as { duplicate?: boolean }).duplicate ? 200 : 201, data);
}
