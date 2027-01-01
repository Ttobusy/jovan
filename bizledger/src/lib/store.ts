import { createClient } from "@/lib/supabase/server";

/** The name of the JOVAN store linked to this business. Only its owner gets an answer. */
export async function linkedStore(businessId: string): Promise<string | null> {
  const db = await createClient();
  const { data } = await db.from("shop_stores").select("name").eq("business_id", businessId).maybeSingle();
  return data?.name ?? null;
}

/** Opens a product's listing in the JOVAN store page. */
export const editListing = (sourceId: string) => `/store?page=products&edit=${encodeURIComponent(sourceId)}`;
export const ADD_LISTING = "/store?page=products&do=add";
