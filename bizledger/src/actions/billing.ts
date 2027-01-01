"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { friendlyError, roleError } from "@/lib/action-utils";
import { requireBusiness } from "@/lib/auth";
import { openCheckout, paymentsReady } from "@/lib/paystack";
import { planByCode } from "@/lib/plans";
import { createClient } from "@/lib/supabase/server";

/** Sends the owner to Paystack, or to the account details for a bank transfer. */
export async function payForPlanAction(_: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const { business, role, user } = await requireBusiness();
  const denied = roleError(role, "billing.manage");
  if (denied) return { error: denied };
  const plan = planByCode(String(form.get("plan") ?? ""));
  if (!plan) return { error: "Choose monthly or yearly." };

  if (form.get("how") === "transfer") {
    const { data, error } = await (await createClient()).rpc("start_plan_transfer", { p_business_id: business.id, p_plan: plan.code });
    if (error) return { error: friendlyError(error.message) };
    redirect(`/settings?tab=billing&payment=${data.reference}`);
  }
  if (!paymentsReady()) return { error: "Online payment is not switched on yet." };
  if (!user.email) return { error: "Add an email address to your account first. Paystack sends your receipt there." };

  const db = await createClient();
  const { data, error } = await db.rpc("start_plan_payment", { p_business_id: business.id, p_plan: plan.code });
  if (error) return { error: friendlyError(error.message) };

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  let url: string;
  try {
    url = await openCheckout({
      email: user.email,
      kobo: data.amount_kobo,
      reference: data.reference,
      callback: `${proto}://${host}/api/billing/return`,
      plan: plan.name,
    });
  } catch (e) {
    console.error("billing:", (e as Error).message);
    return { error: "Paystack could not be reached, and you have not been charged. Try again in a minute." };
  }
  redirect(url);
}

const PICTURES: [string, number[]][] = [["image/jpeg", [0xff, 0xd8, 0xff]], ["image/png", [0x89, 0x50, 0x4e, 0x47]], ["image/webp", [0x52, 0x49, 0x46, 0x46]]];

/** The owner sends proof of a transfer. The plan starts only when an admin confirms the money. */
export async function transferSentAction(form: FormData): Promise<{ error?: string }> {
  const { role } = await requireBusiness();
  const denied = roleError(role, "billing.manage");
  if (denied) return { error: denied };
  const proof = form.get("proof");
  const bytes = proof instanceof Blob && proof.size <= 800_000 ? Buffer.from(await proof.arrayBuffer()) : null;
  // Judged by what the file is, not by what it calls itself.
  const type = bytes && PICTURES.find(([, start]) => start.every((b, i) => bytes[i] === b))?.[0];
  if (!bytes || !type) return { error: "Add the screenshot of your transfer, as a JPEG, PNG or WebP picture." };
  const naira = Number(String(form.get("amount") ?? "").replace(/[₦,\s]/g, ""));
  if (!Number.isFinite(naira) || naira <= 0 || naira > 100_000_000) return { error: "Enter the amount you sent, in numbers." };
  const { data, error } = await (await createClient()).rpc("plan_transfer_sent", {
    p_reference: String(form.get("reference") ?? ""),
    p_sender_name: String(form.get("sender") ?? ""),
    p_bank_ref: String(form.get("bank_ref") ?? ""),
    p_sent_kobo: Math.round(naira * 100),
    p_image: `data:${type};base64,${bytes.toString("base64")}`,
  });
  if (error) return { error: friendlyError(error.message) };
  if (data !== "sent") return { error: "This payment is already settled. Open Billing again to see it." };
  revalidatePath("/", "layout"); // the line across the top changes too
  redirect("/settings?tab=billing");
}
