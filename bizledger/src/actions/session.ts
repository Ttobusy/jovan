"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BUSINESS_COOKIE, getBusinessContext, requireUser } from "@/lib/auth";
import { fromJovan, isStoreId, openLinkedStore } from "@/lib/linked-store";
import { createClient } from "@/lib/supabase/server";

/** Switch the active business (multi-tenant switcher in the top bar). */
export async function switchBusiness(formData: FormData) {
  const user = await requireUser();
  const businessId = String(formData.get("business_id") ?? "").trim();
  if (!businessId) return;

  const supabase = await createClient();
  // Membership is re-checked server side; RLS would reject the read anyway.
  const { data } = await supabase
    .from("business_members")
    .select("business_id")
    .eq("business_id", businessId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!data) return;

  const cookieStore = await cookies();
  cookieStore.set(BUSINESS_COOKIE, businessId, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });

  revalidatePath("/", "layout");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const cookieStore = await cookies();
  cookieStore.delete(BUSINESS_COOKIE);
  redirect("/login");
}

/** Signs out on this device only, then asks for the account linked to this JOVAN store. */
export async function switchAccount(formData: FormData) {
  const store = formData.get("store");
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  (await cookies()).delete(BUSINESS_COOKIE);
  redirect(isStoreId(store) ? `/login?next=${encodeURIComponent(fromJovan(store))}` : "/login");
}

/** Looks for the linked account again after JOVAN did not answer. */
export async function retryLinkedStore(formData: FormData) {
  await requireUser();
  const store = formData.get("store");
  redirect(isStoreId(store) ? await openLinkedStore(store) : "/");
}

/** Re-read the context after a mutation so the UI reflects the change. */
export async function refreshApp() {
  revalidatePath("/", "layout");
}

/** Used by the onboarding flow to remember which business was just created. */
export async function selectBusiness(businessId: string) {
  const user = await requireUser();
  const supabase = await createClient();
  const { data } = await supabase
    .from("business_members")
    .select("business_id")
    .eq("business_id", businessId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!data) return;

  const cookieStore = await cookies();
  cookieStore.set(BUSINESS_COOKIE, businessId, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
}

export async function currentBusinessId(): Promise<string | null> {
  const context = await getBusinessContext();
  return context?.business.id ?? null;
}
