"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { friendlyError } from "@/lib/action-utils";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { readProofCode } from "@/lib/proof-code";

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
    admin.from("subscriptions").select("plan_code, status, amount").or(`status.neq.active,current_period_end.gt.${new Date().toISOString()}`),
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

export interface TransferRow {
  reference: string;
  plan_code: string;
  amount_kobo: number;
  status: "pending" | "sent" | "failed" | "paid" | "review";
  bank_ref: string | null;
  sent_kobo: number | null;
  decided_at: string | null;
  /** Another payment that gave the same bank reference. */
  twin: string | null;
  sender_name: string | null;
  sent_at: string | null;
  note: string | null;
  created_at: string;
  business: string;
}

const TRANSFER = "reference, plan_code, amount_kobo, status, bank_ref, bank_ref_flat, sent_kobo, sender_name, sent_at, decided_at, note, created_at, businesses(name)";

async function withTwins(data: unknown): Promise<TransferRow[]> {
  const rows = (data ?? []) as (TransferRow & { bank_ref_flat: string | null; businesses: { name: string } | null })[];
  const refs = rows.flatMap((r) => r.bank_ref_flat ?? []);
  const { data: same } = refs.length
    ? await createAdminClient().from("plan_payments").select("reference, bank_ref_flat, status, businesses(name)").in("bank_ref_flat", refs)
    : { data: [] };
  return rows.map(({ businesses, bank_ref_flat, ...row }) => {
    const twin = (same ?? []).find((t) => t.bank_ref_flat === bank_ref_flat && t.reference !== row.reference);
    const who = (twin?.businesses as unknown as { name: string } | null)?.name ?? "a deleted business";
    return { ...row, business: businesses?.name ?? "a deleted business", twin: twin ? `${who} (${twin.status === "paid" ? "already confirmed" : "not confirmed"})` : null };
  });
}

/** Finds a transfer from a proof code, a pasted bank narration or a bank reference, however old it is. */
export async function findTransfer(typed: string): Promise<{ rows: TransferRow[]; message?: string }> {
  await requireSuperAdmin();
  const flat = typed.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (flat.length < 4) return { rows: [], message: "Enter the whole code or bank reference." };
  const read = readProofCode(typed);
  if (read && "error" in read) return { rows: [], message: read.error };
  const query = createAdminClient().from("plan_payments").select(TRANSFER).eq("method", "transfer");
  const { data } = await (read ? query.like("reference", `${read.starts}%`) : query.eq("bank_ref_flat", flat)).limit(10);
  const rows = await withTwins(data);
  return rows.length ? { rows } : { rows, message: read ? `${read.code} is typed correctly, but no payment has that code.` : "No payment matches that code or reference." };
}

/** Bank transfers that are not confirmed, oldest claim first. */
export async function listTransfers(): Promise<TransferRow[]> {
  await requireSuperAdmin();
  const { data } = await createAdminClient()
    .from("plan_payments")
    .select(TRANSFER)
    .eq("method", "transfer")
    .in("status", ["pending", "sent", "failed"])
    .or(`status.eq.sent,created_at.gt.${new Date(Date.now() - 30 * 86_400_000).toISOString()}`)
    .order("created_at", { ascending: true })
    .limit(200);
  return withTwins(data);
}

/** The database checks that the caller is a platform admin, and records who decided. */
export async function decideTransfer(_: AdminState, form: FormData): Promise<AdminState> {
  await requireSuperAdmin();
  const arrived = form.get("arrived") === "yes";
  if (arrived && form.get("seen") !== "on") return { error: "Open your bank app first, then tick the box." };
  const { data, error } = await (await createClient()).rpc("decide_plan_transfer", {
    p_reference: String(form.get("reference") ?? ""),
    p_arrived: arrived,
    p_note: String(form.get("note") ?? ""),
  });
  if (error) return { error: friendlyError(error.message) };
  if (arrived && data !== "paid") return { error: "The plan could not be started, because the business no longer exists. Send the money back." };
  revalidatePath("/admin");
  return { message: "Done." };
}

export async function savePlanBank(_: AdminState, form: FormData): Promise<AdminState> {
  await requireSuperAdmin();
  const { error } = await (await createClient()).rpc("set_plan_bank", {
    p_bank_name: String(form.get("bank_name") ?? ""),
    p_account_number: String(form.get("account_number") ?? ""),
    p_account_name: String(form.get("account_name") ?? ""),
  });
  if (error) return { error: friendlyError(error.message) };
  revalidatePath("/admin");
  return { message: "Saved. Customers can now pay into this account." };
}
