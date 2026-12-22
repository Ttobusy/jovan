"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export interface AdminState {
  error?: string;
  message?: string;
}

/**
 * Platform super admins are flagged on their profile row. Nothing else
 * grants access: the panel re-checks on every action, not just on render.
 */
async function requireSuperAdmin(): Promise<{ id: string; email: string | null }> {
  const user = await requireUser();
  const admin = createAdminClient();

  const { data: profile } = await admin
    .from("profiles")
    .select("id, email, is_super_admin")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile?.is_super_admin) {
    redirect("/dashboard");
  }

  return { id: profile.id, email: profile.email ?? user.email ?? null };
}

export interface BusinessRow {
  id: string;
  name: string;
  status: string;
  created_at: string;
  owner_email: string | null;
  owner_name: string | null;
  plan_code: string;
  sub_status: string;
  current_period_end: string | null;
  trial_ends_at: string | null;
  member_count: number;
  sales_count: number;
  mrr_contribution: number;
}

/** Every business on the platform, with billing and activity joined in. */
export async function listBusinesses(): Promise<BusinessRow[]> {
  await requireSuperAdmin();
  const admin = createAdminClient();

  const [businesses, subscriptions, members, sales, profiles] = await Promise.all([
    admin.from("businesses").select("id, name, status, created_at, owner_id"),
    admin.from("subscriptions").select(
      "business_id, plan_code, status, current_period_end, trial_ends_at, amount",
    ),
    admin.from("business_members").select("business_id"),
    admin.from("sales").select("business_id, created_at"),
    admin.from("profiles").select("id, email, full_name"),
  ]);

  const profileById = new Map((profiles.data ?? []).map((p) => [p.id, p]));
  const subByBusiness = new Map(
    (subscriptions.data ?? []).map((s) => [s.business_id, s]),
  );

  const memberCounts = new Map<string, number>();
  for (const row of members.data ?? []) {
    memberCounts.set(row.business_id, (memberCounts.get(row.business_id) ?? 0) + 1);
  }

  // 30-day sales count per business, for "is this account alive" at a glance.
  const cutoff = Date.now() - 30 * 86_400_000;
  const recentSales = new Map<string, number>();
  for (const row of sales.data ?? []) {
    const at = new Date(row.created_at).getTime();
    if (at >= cutoff) {
      recentSales.set(row.business_id, (recentSales.get(row.business_id) ?? 0) + 1);
    }
  }

  return (businesses.data ?? [])
    .map((business) => {
      const owner = profileById.get(business.owner_id);
      const sub = subByBusiness.get(business.id);
      return {
        id: business.id,
        name: business.name,
        status: business.status,
        created_at: business.created_at,
        owner_email: owner?.email ?? null,
        owner_name: owner?.full_name ?? null,
        plan_code: sub?.plan_code ?? "trial",
        sub_status: sub?.status ?? "trial",
        current_period_end: sub?.current_period_end ?? null,
        trial_ends_at: sub?.trial_ends_at ?? null,
        member_count: memberCounts.get(business.id) ?? 0,
        sales_count: recentSales.get(business.id) ?? 0,
        mrr_contribution: sub?.status === "active" ? Number(sub.amount ?? 0) : 0,
      };
    })
    .sort((a, b) => b.sales_count - a.sales_count || a.name.localeCompare(b.name));
}

export interface AdminStats {
  totalBusinesses: number;
  activeSubscriptions: number;
  trialing: number;
  suspended: number;
  monthlyRevenue: number;
  yearlyRevenueMonthlyEquiv: number;
  salesLast30d: number;
}

export async function getAdminStats(): Promise<AdminStats> {
  await requireSuperAdmin();
  const admin = createAdminClient();

  const [businesses, subscriptions, sales] = await Promise.all([
    admin.from("businesses").select("id, status", { count: "exact", head: true }),
    admin.from("subscriptions").select("plan_code, status, amount"),
    admin.from("sales").select("id, created_at"),
  ]);

  const subs = subscriptions.data ?? [];
  const cutoff = Date.now() - 30 * 86_400_000;

  const monthly = subs
    .filter((s) => s.status === "active" && s.plan_code === "monthly")
    .reduce((sum, s) => sum + Number(s.amount ?? 0), 0);
  const yearlyMonthlyEquiv = subs
    .filter((s) => s.status === "active" && s.plan_code === "yearly")
    .reduce((sum, s) => sum + Number(s.amount ?? 0) / 12, 0);

  return {
    totalBusinesses: businesses.count ?? 0,
    activeSubscriptions: subs.filter((s) => s.status === "active").length,
    trialing: subs.filter((s) => s.status === "trial").length,
    suspended: (businesses.data ?? []).filter((b) => b.status === "suspended").length,
    monthlyRevenue: Math.round(monthly),
    yearlyRevenueMonthlyEquiv: Math.round(yearlyMonthlyEquiv),
    salesLast30d: (sales.data ?? []).filter(
      (s) => new Date(s.created_at).getTime() >= cutoff,
    ).length,
  };
}

/** Suspend or reinstate a business. Suspension blocks all writes via RLS. */
export async function setBusinessStatus(
  businessId: string,
  status: "active" | "suspended" | "trial",
): Promise<AdminState> {
  const actor = await requireSuperAdmin();
  if (!businessId) return { error: "Missing business." };
  if (!["active", "suspended", "trial"].includes(status)) {
    return { error: "Unknown status." };
  }

  const admin = createAdminClient();

  const { data: business } = await admin
    .from("businesses")
    .select("id, name, status")
    .eq("id", businessId)
    .maybeSingle();

  if (!business) return { error: "Business not found." };
  if (business.status === status) return { message: "Nothing to change." };

  await admin.from("businesses").update({ status }).eq("id", businessId);

  await admin.from("billing_events").insert({
    business_id: businessId,
    event: status === "suspended" ? "admin.suspend" : "admin.reinstate",
    payload: { from: business.status, to: status, by: actor.email },
  });

  revalidatePath("/admin");
  return {
    message:
      status === "suspended"
        ? `${business.name} is suspended - its users can read but not write.`
        : `${business.name} can record transactions again.`,
  };
}

/** Extend or shorten a trial, e.g. when support grants extra days. */
export async function extendTrial(businessId: string, days: number): Promise<AdminState> {
  const actor = await requireSuperAdmin();
  if (!businessId || !Number.isFinite(days) || days < 0 || days > 365) {
    return { error: "Choose between 0 and 365 days." };
  }

  const admin = createAdminClient();
  const { data: business } = await admin
    .from("businesses")
    .select("id, name")
    .eq("id", businessId)
    .maybeSingle();
  if (!business) return { error: "Business not found." };

  const { data: sub } = await admin
    .from("subscriptions")
    .select("trial_ends_at")
    .eq("business_id", businessId)
    .maybeSingle();

  const base = sub?.trial_ends_at ? new Date(sub.trial_ends_at) : new Date();
  const next = new Date(Math.max(base.getTime(), Date.now()) + days * 86_400_000);

  await admin
    .from("subscriptions")
    .update({ trial_ends_at: next.toISOString(), updated_at: new Date().toISOString() })
    .eq("business_id", businessId);
  await admin
    .from("businesses")
    .update({ trial_ends_at: next.toISOString(), status: "trial" })
    .eq("id", businessId);

  await admin.from("billing_events").insert({
    business_id: businessId,
    event: "admin.trial_extended",
    payload: { days, to: next.toISOString(), by: actor.email },
  });

  revalidatePath("/admin");
  return { message: `${business.name}'s trial now ends ${next.toLocaleDateString("en-NG")}.` };
}

/** Recent billing events, for debugging "did Paystack call us?". */
export async function listBillingEvents(limit = 30): Promise<
  Array<{ id: number; event: string; reference: string | null; processed_at: string; business_id: string | null }>
> {
  await requireSuperAdmin();
  const admin = createAdminClient();
  const { data } = await admin
    .from("billing_events")
    .select("id, event, reference, processed_at, business_id")
    .order("processed_at", { ascending: false })
    .limit(limit);
  return data ?? [];
}
