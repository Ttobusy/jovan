"use server";

import { requireBusiness } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

/** A pass that signs the owner in to their own JOVAN store. It works once, within a minute. */
export async function storeTicketAction(): Promise<{ ticket?: string; error?: string }> {
  const { business, role } = await requireBusiness();
  if (!can(role, "keys.manage")) return { error: "Only the owner can open the JOVAN store." };
  const db = await createClient();
  const { data, error } = await db.rpc("shop_ticket", { p_business_id: business.id });
  if (error || !data) return { error: "Your JOVAN store is no longer linked. Link it again in Connect." };
  return { ticket: String(data) };
}
