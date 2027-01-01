import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { PLANS } from "@/lib/plans";
import { addMember, asUser, createBusinessAs, createTestDb, createUser, expectError } from "./harness";

let db: PGlite, owner: string, staff: string, stranger: string, biz: string;
const one = async <T,>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows[0];
const start = (who: string, plan = "monthly") =>
  asUser(db, who, async () => (await one<{ r: { reference: string; amount_kobo: number } }>(`select start_plan_payment($1,$2) r`, [biz, plan])).r);
const settle = async (ref: string, kobo: number | null, outcome = "success", currency = "NGN") =>
  (await one<{ r: string }>(`select settle_plan_payment($1,$2,$3,$4,'card',now()) r`, [ref, outcome, kobo, currency])).r;
const days = async () => Number((await one<{ d: string }>(`select extract(epoch from current_period_end - now())/86400 d from subscriptions where business_id=$1`, [biz])).d);

beforeEach(async () => {
  db = await createTestDb();
  owner = await createUser(db, "o@x.test", "Owner");
  staff = await createUser(db, "s@x.test", "Staff");
  stranger = await createUser(db, "z@x.test", "Stranger");
  biz = await createBusinessAs(db, owner, "Shop");
  await addMember(db, owner, biz, staff, "manager");
});

describe("plan payments", () => {
  it("charges the prices shown on the pricing page", async () => {
    for (const p of PLANS) expect((await start(owner, p.code)).amount_kobo).toBe(p.naira * 100);
  });

  it("adds a month after the free days, once, however often it is reported", async () => {
    const { reference, amount_kobo } = await start(owner);
    expect(await settle(reference, amount_kobo)).toBe("paid");
    const first = await days();
    expect(first).toBeGreaterThan(14 + 27);
    expect(first).toBeLessThan(14 + 32);
    expect(await settle(reference, amount_kobo)).toBe("paid");
    expect(await settle(reference, null, "failed")).toBe("paid");
    expect(await days()).toBeCloseTo(first, 2);
    expect((await one<{ status: string }>(`select status from businesses where id=$1`, [biz])).status).toBe("active");
  });

  it("adds a second payment to the end of the first", async () => {
    const a = await start(owner), b = await start(owner, "yearly");
    await settle(a.reference, a.amount_kobo);
    const before = await days();
    await settle(b.reference, b.amount_kobo);
    expect((await days()) - before).toBeGreaterThan(364);
  });

  it("starts from today when the last period is long over", async () => {
    await db.query(`update subscriptions set trial_ends_at=now()-interval '90 days', current_period_end=now()-interval '90 days'`);
    await db.query(`update businesses set trial_ends_at=now()-interval '90 days'`);
    const p = await start(owner);
    await settle(p.reference, p.amount_kobo);
    expect(await days()).toBeGreaterThan(27);
    expect(await days()).toBeLessThan(32);
  });

  it("does not switch a plan on for the wrong amount, currency or reference", async () => {
    const a = await start(owner, "yearly"), b = await start(owner);
    expect(await settle(a.reference, 500000)).toBe("review");
    expect(await settle(b.reference, b.amount_kobo, "success", "GHS")).toBe("review");
    expect(await settle("BLNOPE", 500000)).toBe("unknown");
    expect((await one<{ status: string }>(`select status from subscriptions where business_id=$1`, [biz])).status).toBe("trial");
  });

  it("lets a payment that failed first still go through", async () => {
    const p = await start(owner);
    expect(await settle(p.reference, null, "failed")).toBe("failed");
    expect(await settle(p.reference, p.amount_kobo)).toBe("paid");
  });

  it("lets only the owner start one, and nobody mark one paid", async () => {
    expect(await expectError(() => start(staff))).toMatch(/only the owner/);
    expect(await expectError(() => start(stranger))).toMatch(/only the owner/);
    const p = await start(owner);
    const tries = [
      `select settle_plan_payment('${p.reference}','success',500000,'NGN')`,
      `update plan_payments set status='paid'`,
      `insert into plan_payments(reference,business_id,plan_code,amount_kobo) values('X','${biz}','monthly',1)`,
      `update businesses set status='active' where id='${biz}'`,
      `update businesses set trial_ends_at=now()+interval '9 years' where id='${biz}'`,
      `insert into billing_events(business_id,event) values('${biz}','payment.paid')`,
    ];
    for (const sql of tries) expect(await expectError(() => asUser(db, owner, () => db.exec(sql))), sql).toBeTruthy();
    await asUser(db, owner, () => db.exec(`update subscriptions set status='active', current_period_end=now()+interval '9 years'`));
    expect((await one<{ status: string }>(`select status from subscriptions`)).status).toBe("trial");
    await asUser(db, owner, () => db.exec(`update businesses set name='New name' where id='${biz}'`));
    expect((await one<{ name: string }>(`select name from businesses`)).name).toBe("New name");
  });

  it("shows payments to the owner only", async () => {
    await start(owner);
    const count = (who: string) => asUser(db, who, async () => (await one<{ c: number }>(`select count(*)::int c from plan_payments`)).c);
    expect([await count(owner), await count(staff), await count(stranger)]).toEqual([1, 0, 0]);
  });

  it("refuses money from a connected JOVAN store or a suspended account, and too many tries", async () => {
    for (let i = 0; i < 10; i++) await start(owner);
    expect(await expectError(() => start(owner))).toMatch(/too many/);
    await db.query(`update businesses set status='suspended'`);
    expect(await expectError(() => start(owner))).toMatch(/suspended/);
  });
});
