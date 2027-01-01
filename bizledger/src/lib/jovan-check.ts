import { JOVAN_URL } from "@/lib/plans";
import { createAdminClient } from "@/lib/supabase/admin";

/** Asks JOVAN whether a store holds this key. Throws when there is no clear answer. */
export async function storeHoldsKey(storeId: string, keyHash: string): Promise<boolean> {
  const res = await fetch(`${JOVAN_URL}/api/vendor?action=bizledger-holds`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ store_id: storeId, key_hash: keyHash }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  const data = (await res.json().catch(() => null)) as { holds?: unknown } | null;
  if (!res.ok || typeof data?.holds !== "boolean") throw new Error(`JOVAN gave no answer (${res.status})`);
  return data.holds;
}

/**
 * About once a day, makes sure the connected store still exists and is still
 * linked. Only a clear "no" disconnects it; silence changes nothing.
 */
export async function recheckStore(businessId: string): Promise<void> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const db = createAdminClient();
    const { data } = await db.rpc("store_to_check", { p_business_id: businessId });
    const due = data as { store_id: string; key_id: string; key_hash: string } | null;
    if (due && !(await storeHoldsKey(due.store_id, due.key_hash))) await db.rpc("store_gone", { p_business_id: businessId, p_key_id: due.key_id });
  } catch (e) {
    console.error("store check:", (e as Error).message);
  }
}
