import { cookies } from "next/headers";
import { BUSINESS_COOKIE, getBusinessContext } from "@/lib/auth";
import { storeHoldsKey } from "@/lib/jovan-check";
import { createAdminClient } from "@/lib/supabase/admin";

export const isStoreId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9-]{1,64}$/.test(value);

/** Where a seller goes when they press BizLedger in JOVAN. */
export const fromJovan = (storeId: string) => `/from-jovan?store=${storeId}`;

/**
 * Which of these businesses this JOVAN store is linked to, or null.
 * Only pass businesses the signed-in person belongs to: this reads past the
 * row rules, and must never say anything about somebody else's business.
 */
export async function linkedBusiness(storeId: string, businessIds: string[]): Promise<string | null> {
  if (!businessIds.length) return null;
  const db = createAdminClient();
  const { data: store, error } = await db
    .from("shop_stores")
    .select("business_id")
    .eq("store_id", storeId)
    .in("business_id", businessIds)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (store) return store.business_id as string;

  // Stores connected before BizLedger kept a record of them: JOVAN knows which key they hold.
  const { data: keys, error: keysError } = await db
    .from("api_keys")
    .select("business_id, key_hash")
    .in("business_id", businessIds)
    .is("revoked_at", null)
    .order("created_at", { ascending: false })
    .limit(20);
  if (keysError) throw new Error(keysError.message);
  const held = await Promise.all((keys ?? []).map((k) => storeHoldsKey(storeId, k.key_hash as string)));
  return ((keys ?? [])[held.indexOf(true)]?.business_id as string | undefined) ?? null;
}

/**
 * Opens the business linked to this store for the signed-in person and returns
 * where to send them. Any other account gets a question, not a dashboard.
 * Server actions must redirect here directly: going through the /from-jovan
 * route from one leaves that address in the browser, where buttons fail.
 */
export async function openLinkedStore(storeId: string): Promise<string> {
  const asked = `/from-jovan/account?store=${storeId}`;
  const context = await getBusinessContext();
  let businessId: string | null;
  try {
    businessId = await linkedBusiness(storeId, context?.memberships.map((m) => m.business.id) ?? []);
  } catch (e) {
    console.error("from jovan:", (e as Error).message);
    return `${asked}&failed=1`;
  }
  if (!businessId) return asked;
  (await cookies()).set(BUSINESS_COOKIE, businessId, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  return "/dashboard";
}
