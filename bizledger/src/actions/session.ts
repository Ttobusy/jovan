"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BUSINESS_COOKIE, getBusinessContext, requireUser } from "@/lib/auth";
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
