import { createHmac, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Talking to Paystack. Server only: it uses the secret key.
 * Whatever a browser or a webhook says, a plan is only switched on after
 * asking Paystack about that reference ourselves.
 */
const LOCAL = process.env.PAYSTACK_API_URL ?? "";
// Only the pretend Paystack on this computer may stand in for the real one.
const API = /^http:\/\/127\.0\.0\.1:\d+\//.test(LOCAL) && !process.env.VERCEL ? LOCAL : "https://api.paystack.co";

export const REFERENCE = /^BL[0-9A-F]{32}$/;

const secret = () => process.env.PAYSTACK_SECRET_KEY?.trim() ?? "";

/** Online payment shows only when both server keys are in place. */
export function paymentsReady(): boolean {
  if (!secret() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return false;
  // A test key on the live site would hand out plans for pretend money.
  return process.env.VERCEL_ENV !== "production" || secret().startsWith("sk_live_");
}

async function call<T>(path: string, body?: unknown): Promise<{ status: number; data: T | null }> {
  const res = await fetch(API + path, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${secret()}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await res.json().catch(() => null)) as { status?: boolean; data?: T } | null;
  return { status: res.status, data: res.ok && json?.status ? (json.data ?? null) : null };
}

/** Opens a checkout and returns the address of Paystack's payment page. */
export async function openCheckout(p: { email: string; kobo: number; reference: string; callback: string; plan: string }): Promise<string> {
  const { status, data } = await call<{ authorization_url?: string }>("/transaction/initialize", {
    email: p.email,
    amount: p.kobo,
    currency: "NGN",
    reference: p.reference,
    callback_url: p.callback,
    metadata: { product: "BizLedger", plan: p.plan },
  });
  if (!data?.authorization_url) throw new Error(`Paystack did not open a checkout (${status})`);
  return data.authorization_url;
}

interface Transaction {
  status: string;
  reference: string;
  amount: number;
  currency: string;
  channel: string | null;
  paid_at: string | null;
  domain?: string;
}

/**
 * Asks Paystack what happened to a payment and records it. Safe to repeat.
 * Throws when Paystack or the database can't be reached, so callers can retry.
 */
export async function settlePayment(reference: string): Promise<"paid" | "pending" | "failed" | "review" | "unknown"> {
  if (!REFERENCE.test(reference) || !paymentsReady()) return "unknown";
  const { status, data } = await call<Transaction>(`/transaction/verify/${reference}`);
  if (!data) {
    // Paystack answers 400 or 404 for a payment it has never seen.
    if (status === 400 || status === 404) return "pending";
    throw new Error(`Paystack could not check a payment (${status})`);
  }
  if (data.reference !== reference) return "unknown";
  if (process.env.VERCEL_ENV === "production" && data.domain !== "live") return "unknown";

  const outcome = data.status === "success" || data.status === "failed" ? data.status : "pending";
  const { data: result, error } = await createAdminClient().rpc("settle_plan_payment", {
    p_reference: reference,
    p_outcome: outcome,
    p_paid_kobo: data.amount,
    p_currency: data.currency,
    p_channel: data.channel,
    p_paid_at: data.paid_at,
  });
  if (error) throw new Error(`A payment could not be recorded: ${error.message}`);
  return result;
}

/** True when a webhook really came from Paystack. */
export function signedByPaystack(raw: string, signature: string | null): boolean {
  if (!signature || !secret()) return false;
  const a = Buffer.from(createHmac("sha512", secret()).update(raw).digest("hex"));
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}
