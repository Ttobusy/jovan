"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Template } from "@/lib/types";

export interface BusinessState {
  error?: string;
}

const TEMPLATES: Template[] = ["retail", "restaurant", "salon", "pharmacy", "services"];

/** Create a business, seed its template and select it in one round trip. */
export async function createBusinessAction(
  _prev: BusinessState,
  formData: FormData,
): Promise<BusinessState> {
  const user = await requireUser();

  const name = String(formData.get("name") ?? "").trim();
  const template = String(formData.get("template") ?? "retail") as Template;
  const withSample = formData.get("sample") === "on";

  if (name.length < 2) return { error: "Give your business a name (2 characters or more)." };
  if (!TEMPLATES.includes(template)) return { error: "Choose one of the templates." };

  const supabase = await createClient();

  const { data, error } = await supabase.rpc("create_business", {
    p_name: name,
    p_template: template,
    p_slug: null,
  });

  if (error) return { error: error.message };

  const result = data as { id: string };
  if (!result?.id) return { error: "Could not create the business. Try again." };

  if (withSample) {
    const { error: seedError } = await supabase.rpc("seed_sample_data", {
      p_business_id: result.id,
    });
    // Sample data is a nicety - never block signup on it.
    if (seedError) console.error("sample data", seedError.message);
  }

  const { cookies } = await import("next/headers");
  const cookieStore = await cookies();
  cookieStore.set("bl_business", result.id, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });

  revalidatePath("/", "layout");
  redirect("/dashboard");
}

/** Add another business from the switcher. */
export async function addBusinessAction(
  _prev: BusinessState,
  formData: FormData,
): Promise<BusinessState> {
  return createBusinessAction(_prev, formData);
}

export async function dismissChecklist() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data } = await supabase
    .from("business_members")
    .select("business_id")
    .eq("user_id", user.id)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (!data) return;

  await supabase
    .from("businesses")
    .update({ settings: { onboarding_dismissed: true } })
    .eq("id", data.business_id);

  revalidatePath("/dashboard");
}
