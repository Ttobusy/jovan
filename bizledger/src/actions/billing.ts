"use server";

import { revalidatePath } from "next/cache";
import { requireBusiness } from "@/lib/auth";
import { appUrl, initializeTransaction, newReference } from "@/lib/paystack";
import { planByCode, toKobo } from "@/lib/plans";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export interface BillingState {
  error?: string;
  message?: string;
  /** Where the browser should go to complete payment. */
  checkoutUrl?: string;
}

/**
 * Start a Paystack checkout for a plan.
 *
 * Nothing is trusted from the browser: the amount comes from our own plan
 * table, the reference is generated here, and the subscription row is only
 * updated by the webhook after Paystack confirms the money moved.
 */
export async function startCheckout(
  _prev: BillingState,
  formData: FormData,
): Promise<BillingState> {
  const { user, business, role } = await requireBusiness();

  if (role !== "owner") {
    return { error: "Only the owner can change the plan." };
  }

  const planCode = String(formData.get("plan") ?? "");
  const plan = planByCode(planCode);
  if (!plan) return { error: "Choose a plan to continue." };

  const email = user.email;
  if (!email) return { error: "Add an email address to your account first." };

  // Read the existing subscription with the user's own client (RLS applies).
  const supabase = await createClient();
  const { data: subscription } = await supabase
    .from("subscriptions")
    .select("paystack_customer_code, status, plan_code")
    .eq("business_id", business.id)
    .maybeSingle();

  if (subscription?.status === "suspended") {
    return { error: "This account is suspended. Contact support before paying again." };
  }

  const reference = newReference(business.id);
  const appUrlBase = appUrl();

  try {
    const result = await initializeTransaction({
      amountKobo: toKobo(plan.naira),
      email,
      reference,
      callbackUrl: `${appUrlBase}/settings?tab=billing&reference=${reference}`,
      customerCode: subscription?.paystack_customer_code ?? undefined,
      metadata: {
        business_id: business.id,
        plan: plan.code,
        interval: plan.interval,
        kind: "subscription",
      },
    });

    // Park the reference so the webhook can match it to this business even
    // if the customer never returns from checkout.
    const admin = createAdminClient();
    await admin.from("billing_events").insert({
      business_id: business.id,
      event: "checkout.started",
      reference,
      payload: { plan: plan.code, amount: toKobo(plan.naira), email },
    });

    return { checkoutUrl: result.authorization_url };
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? `Could not start payment: ${error.message}`
          : "Could not start payment. Try again.",
    };
  }
}

/**
 * Called from the success page. Verifies the reference straight with Paystack
 * rather than trusting the query string, then applies it immediately so the
 * customer does not have to wait for the webhook.
 */
export async function confirmPayment(reference: string): Promise<BillingState> {
  const { business, role } = await requireBusiness();
  if (role !== "owner") return { error: "Only the owner can confirm a payment." };
  if (!reference || reference.length > 120) return { error: "Invalid payment reference." };

  const admin = createAdminClient();

  // Only confirm references we started for this business.
  const { data: event } = await admin
    .from("billing_events")
    .select("business_id, payload")
    .eq("reference", reference)
    .eq("event", "checkout.started")
    .maybeSingle();

  if (!event || event.business_id !== business.id) {
    return { error: "That payment reference does not belong to this business." };
  }

  try {
    const { verifyTransaction } = await import("@/lib/paystack");
    const transaction = await verifyTransaction(reference);

    if (transaction.status !== "success") {
      return { message: "Payment not completed yet. If you paid, wait a moment and refresh." };
    }

    await applySuccessfulPayment(reference, transaction.metadata ?? {});
    revalidatePath("/settings");
    return { message: "Payment confirmed. Your plan is now active." };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not confirm the payment.",
    };
  }
}

/**
 * Shared by the webhook and the success page. Idempotent: running it twice
 * for the same reference changes nothing.
 */
export async function applySuccessfulPayment(
  reference: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  const admin = createAdminClient();

  const { data: existing } = await admin
    .from("billing_events")
    .select("id")
    .eq("reference", reference)
    .eq("event", "charge.success")
    .maybeSingle();

  const businessId =
    typeof metadata.business_id === "string" ? metadata.business_id : null;

  if (!businessId) return;

  const planCode = metadata.plan === "yearly" ? "yearly" : "monthly";
  const interval = planCode === "yearly" ? "yearly" : "monthly";
  const amount = typeof metadata.amount === "number" ? metadata.amount : 0;

  const now = new Date();
  const periodEnd = new Date(now);
  if (interval === "yearly") periodEnd.setFullYear(periodEnd.getFullYear() + 1);
  else periodEnd.setMonth(periodEnd.getMonth() + 1);

  await admin.from("subscriptions").upsert(
    {
      business_id: businessId,
      plan_code: planCode,
      status: "active",
      interval,
      amount: amount / 100,
      currency: "NGN",
      current_period_start: now.toISOString(),
      current_period_end: periodEnd.toISOString(),
      trial_ends_at: null,
      cancelled_at: null,
      updated_at: now.toISOString(),
    },
    { onConflict: "business_id" },
  );

  await admin
    .from("businesses")
    .update({ status: "active", updated_at: now.toISOString() })
    .eq("id", businessId)
    .eq("status", "trial");

  if (!existing) {
    await admin.from("billing_events").insert({
      business_id: businessId,
      event: "charge.success",
      reference,
      payload: { plan: planCode, amount, received_at: now.toISOString() },
    });
  }

  revalidatePath("/", "layout");
}

/** Stop auto-renewal at the end of the current period. */
export async function cancelSubscription(): Promise<BillingState> {
  const { business, role } = await requireBusiness();
  if (role !== "owner") return { error: "Only the owner can cancel the plan." };

  const admin = createAdminClient();
  const now = new Date().toISOString();

  await admin
    .from("subscriptions")
    .update({ status: "cancelled", cancelled_at: now, updated_at: now })
    .eq("business_id", business.id)
    .in("status", ["active", "past_due"]);

  await admin.from("billing_events").insert({
    business_id: business.id,
    event: "subscription.cancelled",
    payload: { at: now },
  });

  revalidatePath("/settings");
  return { message: "Your plan will not renew. You keep access until the period ends." };
}
