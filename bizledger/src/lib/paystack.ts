/**
 * Paystack REST helpers.
 *
 * Only ever called from the server: the secret key lives in
 * PAYSTACK_SECRET_KEY and must never reach the browser. The webhook is the
 * source of truth for a payment - the browser redirect is only a hint.
 */

import { createHmac, timingSafeEqual } from "node:crypto";

const BASE_URL = "https://api.paystack.co";

export interface InitializeOptions {
  /** Amount in kobo (NGN x100). */
  amountKobo: number;
  email: string;
  /** Ours: which business is paying. */
  reference: string;
  callbackUrl?: string;
  metadata?: Record<string, unknown>;
  /** Paystack customer code, when we already have one. */
  customerCode?: string;
}

export interface InitializeResult {
  authorization_url: string;
  access_code: string;
  reference: string;
}

function secretKey(): string {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new Error("PAYSTACK_SECRET_KEY is not configured.");
  return key;
}

async function paystackFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${secretKey()}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    // Paystack calls are user-facing; keep them snappy but not tight.
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });

  const body = (await res.json().catch(() => ({}))) as {
    status?: boolean;
    message?: string;
    data?: T;
  };

  if (!res.ok || body.status === false) {
    throw new Error(body.message ?? `Paystack request failed (${res.status}).`);
  }

  return body.data as T;
}

/** Create a one-off payment for the current billing cycle. */
export async function initializeTransaction(options: InitializeOptions): Promise<InitializeResult> {
  return paystackFetch<InitializeResult>("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      amount: options.amountKobo,
      email: options.email,
      reference: options.reference,
      currency: "NGN",
      ...(options.callbackUrl ? { callback_url: options.callbackUrl } : {}),
      ...(options.customerCode ? { customer: options.customerCode } : {}),
      metadata: {
        ...options.metadata,
        cancel_action: options.callbackUrl,
      },
    }),
  });
}

/** Read a transaction back from Paystack (used by the success page). */
export async function verifyTransaction(reference: string): Promise<{
  status: string;
  amount: number;
  currency: string;
  paid_at: string | null;
  channel: string | null;
  customer: { email?: string; customer_code?: string };
  metadata: Record<string, unknown> | null;
}> {
  return paystackFetch(`/transaction/verify/${encodeURIComponent(reference)}`);
}

/**
 * Validate the `x-paystack-signature` header against HMAC-SHA512 of the raw
 * body. Returns false when the secret is missing so a misconfigured server
 * fails closed rather than accepting forged events.
 */
export function verifyWebhookSignature(rawBody: string, signature: string | null): boolean {
  if (!signature) return false;
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) return false;

  const expected = createHmac("sha512", key).update(rawBody).digest("hex");
  try {
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(signature, "utf8");
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/** Reference format: bl_{businessId-short}_{random}. Safe to put in a URL. */
export function newReference(businessId: string): string {
  const short = businessId.replace(/-/g, "").slice(0, 12);
  const random = Math.random().toString(36).slice(2, 10);
  return `bl_${short}_${random}`;
}

export function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
}
