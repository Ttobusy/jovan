import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { paymentsReady, settlePayment, signedByPaystack } from "@/lib/paystack";

const keys = (secret: string, service = "s", env = "") => {
  vi.stubEnv("PAYSTACK_SECRET_KEY", secret);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", service);
  vi.stubEnv("VERCEL_ENV", env);
};
const REF = `BL${"A".repeat(32)}`;
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("paystack", () => {
  it("stays off until both keys are set, and never takes a test key on the live site", () => {
    keys(""); expect(paymentsReady()).toBe(false);
    keys("sk_test_x", ""); expect(paymentsReady()).toBe(false);
    keys("sk_test_x"); expect(paymentsReady()).toBe(true);
    keys("sk_test_x", "s", "production"); expect(paymentsReady()).toBe(false);
    keys("sk_live_x", "s", "production"); expect(paymentsReady()).toBe(true);
  });
  it("refuses a pretend payment on the live site", async () => {
    keys("sk_live_x", "s", "production");
    vi.stubGlobal("fetch", async () => Response.json({ status: true, data: { status: "success", reference: REF, amount: 500000, currency: "NGN", domain: "test" } }));
    expect(await settlePayment(REF)).toBe("unknown");
  });
  it("lets the caller retry when Paystack is down", async () => {
    keys("sk_test_x");
    vi.stubGlobal("fetch", async () => new Response("down", { status: 502 }));
    await expect(settlePayment(REF)).rejects.toThrow(/502/);
  });
  it("accepts only Paystack's own signature", () => {
    keys("sk_test_x");
    expect(signedByPaystack("{}", createHmac("sha512", "sk_test_x").update("{}").digest("hex"))).toBe(true);
    expect(signedByPaystack("{}", createHmac("sha512", "other").update("{}").digest("hex"))).toBe(false);
    expect(signedByPaystack("{}", null)).toBe(false);
  });
});
