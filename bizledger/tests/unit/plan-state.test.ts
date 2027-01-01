import { describe, expect, it } from "vitest";
import { planNotice, planState } from "@/lib/plan-state";

const now = Date.parse("2027-01-10T12:00:00Z");
const at = (days: number) => new Date(now + days * 86_400_000).toISOString();
const base: Parameters<typeof planState>[0] = { store: null, plan: "trial", status: "trial", periodEnd: null, trialEnd: at(10) };
const see = (f: Partial<typeof base>, limit: Parameters<typeof planNotice>[1] = null) => {
  const s = planState({ ...base, ...f }, now);
  return [s.kind, planNotice(s, limit, now)];
};

describe("where a plan stands", () => {
  it("stays quiet until the free days are nearly over", () => {
    expect(see({})).toEqual(["trial", null]);
    expect(see({ trialEnd: at(2) })).toEqual(["trial", "Your free days end on 12 Jan 2027."]);
    expect(see({ trialEnd: at(-1) }, { stops_at: at(6), stopped: false })).toEqual(["ended", "Your free days have ended. New records stop on 16 Jan 2027."]);
    expect(see({ trialEnd: at(-9) }, { stops_at: at(-2), stopped: true })).toEqual(["ended", "Your free days have ended, so new records are off."]);
    expect(see({ trialEnd: at(-9) }, { stops_at: at(1), stopped: false, checking: true })).toEqual(["ended", "Your free days have ended. Your transfer is being checked, and you can keep recording."]);
    expect(see({ trialEnd: at(-9) }, { stops_at: at(-1), stopped: true, checking: true })).toEqual(["ended", "Your free days have ended. New records are off until we confirm your transfer."]);
  });
  it("follows the paid period, and ends by its date", () => {
    const paid = { plan: "yearly", status: "active", trialEnd: at(-300) };
    expect(see({ ...paid, periodEnd: at(200) })).toEqual(["paid", null]);
    expect(see({ ...paid, periodEnd: at(3) })).toEqual(["paid", "Your plan ends on 13 Jan 2027."]);
    expect(see({ ...paid, periodEnd: at(-2) })).toEqual(["ended", "Your plan ended on 8 Jan 2027."]);
  });
  it("is free with a connected JOVAN store, whatever the dates say", () => {
    expect(see({ store: "Ada Bags", trialEnd: at(-90) })).toEqual(["jovan", null]);
  });
});
