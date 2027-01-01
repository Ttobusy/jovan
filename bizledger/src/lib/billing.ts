import { paymentsReady, settlePayment } from "@/lib/paystack";
import { planState, type PlanLimit, type PlanState } from "@/lib/plan-state";
import { linkedStore } from "@/lib/store";
import { createClient } from "@/lib/supabase/server";

export interface PlanPayment {
  reference: string;
  plan_code: string;
  amount_kobo: number;
  status: "pending" | "sent" | "paid" | "failed" | "review";
  method: "online" | "transfer";
  bank_ref: string | null;
  sender_name: string | null;
  sent_kobo: number | null;
  note: string | null;
  channel: string | null;
  period_end: string | null;
  created_at: string;
}

/** The account that transfers go to. */
export interface PlanBank {
  bank_name: string;
  account_number: string;
  account_name: string;
}

/** Null until the admin has typed it in, which keeps payment by transfer hidden. */
export async function readPlanBank(): Promise<PlanBank | null> {
  const { data } = await (await createClient()).rpc("plan_bank_details");
  return (data as PlanBank | null) ?? null;
}

/**
 * React hands back the first answer when the same read is repeated in one render.
 * A signal opts out, which matters after a payment has just been recorded.
 */
const fresh = () => new AbortController().signal;

/** Only the owner gets a true answer: the plan is hidden from everyone else. */
export async function readPlan(businessId: string, trialEnd: string | null): Promise<PlanState> {
  const db = await createClient();
  const [store, { data }] = await Promise.all([
    linkedStore(businessId),
    db.from("subscriptions").select("plan_code, status, trial_ends_at, current_period_end").eq("business_id", businessId).abortSignal(fresh()).maybeSingle(),
  ]);
  return planState({
    store,
    plan: data?.plan_code ?? null,
    status: data?.status ?? null,
    periodEnd: data?.current_period_end ?? null,
    trialEnd: data?.trial_ends_at ?? trialEnd,
  });
}

/** Anyone in the business may ask this, so staff can be told why saving is off. */
export async function readLimit(businessId: string): Promise<PlanLimit | null> {
  const db = await createClient();
  const { data } = await db.rpc("plan_limit", { p_business_id: businessId });
  return (data as PlanLimit | null) ?? null;
}

async function readPayments(businessId: string): Promise<PlanPayment[]> {
  const db = await createClient();
  const { data } = await db
    .from("plan_payments")
    .select("reference, plan_code, amount_kobo, status, method, bank_ref, sender_name, sent_kobo, note, channel, period_end, created_at")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(24)
    .abortSignal(fresh());
  return (data ?? []) as PlanPayment[];
}

/**
 * Payments, newest first. Asks Paystack about recent unfinished ones, so a bank
 * transfer that lands late is picked up even if its message never reached us.
 */
export async function getPayments(businessId: string): Promise<PlanPayment[]> {
  const rows = await readPayments(businessId);
  const since = Date.now() - 3 * 86_400_000;
  const open = rows.filter((r) => r.method === "online" && r.status === "pending" && new Date(r.created_at).getTime() > since).slice(0, 3);
  if (!open.length || !paymentsReady()) return rows;
  const results = await Promise.all(open.map((r) => settlePayment(r.reference).catch(() => "pending")));
  return results.some((r) => r !== "pending") ? readPayments(businessId) : rows;
}
