import { isSuperAdmin } from "@/lib/auth";
import { REFERENCE } from "@/lib/paystack";
import { createClient } from "@/lib/supabase/server";

/** A payment screenshot, for platform admins only. The database checks again. */
export async function GET(_: Request, { params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  if (!REFERENCE.test(reference) || !(await isSuperAdmin())) return new Response("Not found", { status: 404 });
  const { data } = await (await createClient()).rpc("plan_proof_image", { p_reference: reference });
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(String(data ?? ""));
  if (!m) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(m[2], "base64"), {
    headers: { "content-type": m[1], "x-content-type-options": "nosniff", "cache-control": "private, no-store", "content-security-policy": "default-src 'none'; sandbox" },
  });
}
