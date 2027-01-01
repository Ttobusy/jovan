import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createBusinessAs, createTestDb, createUser } from "./harness";

let db: PGlite;
let owner: string;
let biz: string;

const call = async <T>(sql: string, params: unknown[] = []) =>
  asUser(db, owner, async () => (await db.query<{ r: T }>(sql, params)).rows[0].r);

const sell = (amount: number, paid: number, at: string) =>
  call(
    `select record_sale($1, $2::jsonb, null, 'Ada', 0, $3::timestamptz, null, $4::jsonb) as r`,
    [
      biz,
      JSON.stringify([{ name: "Service", qty: 1, unit_price: amount }]),
      at,
      JSON.stringify(paid > 0 ? [{ amount: paid, method_name: "Cash", method_kind: "cash", paid_at: at }] : []),
    ],
  );

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "owner@reports.test", "Owner");
  biz = await createBusinessAs(db, owner, "Report Shop", "services");
  await sell(1000, 1000, "2026-03-01T12:00:00Z");
  await sell(2000, 500, "2026-03-02T12:00:00Z");
  await sell(4000, 4000, "2026-03-08T12:00:00Z");
  await call(`select record_expense($1, 300, null, 'Fuel', '2026-03-02T12:00:00Z'::timestamptz) as r`, [biz]);
});

describe("reports that span more than one day", () => {
  it("profit and loss returns one row per day", async () => {
    const r = await call<{ by_day: Array<{ date: string; revenue: number; expenses: number; net: number }>; revenue: number; net_profit: number }>(
      `select profit_and_loss($1, '2026-03-01', '2026-03-31') as r`, [biz]);
    expect(r.by_day.map((d) => d.date)).toEqual(["2026-03-01", "2026-03-02", "2026-03-08"]);
    expect(r.by_day[1]).toMatchObject({ revenue: 2000, expenses: 300, net: 1700 });
    expect(r.by_day.reduce((a, d) => a + Number(d.net), 0)).toBe(Number(r.net_profit));
  });

  it("cash flow returns one row per day", async () => {
    const r = await call<{ by_day: unknown[]; cash_in: number }>(
      `select cash_flow($1, '2026-03-01', '2026-03-31') as r`, [biz]);
    expect(r.by_day).toHaveLength(3);
    expect(r.cash_in).toBe(5500);
  });

  it("previous cash is money that arrived, not money still owed", async () => {
    const r = await call<{ previous: { cash_received: number } }>(
      `select dashboard_summary($1, '2026-03-04', '2026-03-09') as r`, [biz]);
    expect(r.previous.cash_received).toBe(1500);
  });
});
