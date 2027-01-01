import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addMember, asUser, createBusinessAs, createTestDb, createUser, expectError } from "./harness";

let db: PGlite, admin: string, owner: string, staff: string, biz: string, n = 0;
const one = async <T,>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows[0];
type Started = { reference: string; amount_kobo: number };
const SHOT = "data:image/png;base64,iVBORw0KGgo=";
const start = (plan = "monthly", who = owner) => asUser(db, who, async () => (await one<{ r: Started }>("select start_plan_transfer($1,$2) r", [biz, plan])).r);
const sent = (ref: string, who = owner, p: { name?: string; bank?: string; kobo?: number; image?: string } = {}) =>
  asUser(db, who, async () => (await one<{ r: string }>("select plan_transfer_sent($1,$2,$3,$4,$5) r", [ref, p.name ?? "Ada Obi", p.bank ?? `1000-${n}-${ref.slice(2, 10)}`, p.kobo ?? 500000, p.image ?? SHOT])).r);
const decide = (ref: string, arrived: boolean, note: string | null = null, who = admin) => asUser(db, who, async () => (await one<{ r: string }>("select decide_plan_transfer($1,$2,$3) r", [ref, arrived, note])).r);
const plan = async () => one<{ status: string; plan_code: string; d: number }>("select status, plan_code, (extract(epoch from current_period_end-now())/86400)::float d from subscriptions where business_id=$1", [biz]);
const ended = (days: number) => db.exec(`update subscriptions set trial_ends_at=now()-interval '${days} days', current_period_end=now()-interval '${days} days' where business_id='${biz}'; update businesses set trial_ends_at=now()-interval '${days} days' where id='${biz}'`);
const spend = () => asUser(db, owner, () => db.exec(`select record_expense('${biz}',500,null,'Fuel')`));
const OFF = /New records are off/;

beforeAll(async () => {
  db = await createTestDb();
  await db.exec("update plan_rules set enforced_from=now()-interval '1 year'");
  admin = await createUser(db, "admin@x.test", "Admin");
  await db.query("update profiles set is_super_admin=true where id=$1", [admin]);
});
beforeEach(async () => {
  n++;
  owner = await createUser(db, `to${n}@x.test`, "Owner");
  staff = await createUser(db, `ts${n}@x.test`, "Staff");
  biz = await createBusinessAs(db, owner, "Shop");
  await addMember(db, owner, biz, staff, "manager");
});

describe("paying by bank transfer", () => {
  it("stays closed until the admin has typed in the account", async () => {
    expect(await expectError(() => start())).toMatch(/not available/);
    const set = (who: string, number: string) => asUser(db, who, () => db.query("select set_plan_bank('Test Bank',$1,'BizLedger Test')", [number]));
    expect(await expectError(() => set(owner, "0123456789"))).toMatch(/forbidden/);
    expect(await expectError(() => set(admin, "12345"))).toMatch(/10 digits/);
    await set(admin, "012 345-6789");
    expect((await asUser(db, owner, () => one<{ r: { account_number: string } }>("select plan_bank_details() r"))).r.account_number).toBe("0123456789");
    expect(JSON.stringify((await one("select payload from billing_events where event='admin.bank_changed'")))).not.toContain("0123456789");
  });

  it("starts the plan only when the admin confirms, and only once", async () => {
    const t = await start("yearly");
    expect(t.amount_kobo).toBe(5_000_000);
    expect((await start("yearly")).reference).toBe(t.reference);
    expect(await expectError(() => sent(t.reference, owner, { name: " " }))).toMatch(/name on the account/);
    expect(await expectError(() => sent(t.reference, owner, { bank: "--1" }))).toMatch(/bank reference/);
    expect(await expectError(() => sent(t.reference, owner, { kobo: 0 }))).toMatch(/amount/);
    for (const image of ["", "data:text/html;base64,PGI+", "https://x.test/a.png", SHOT + "A".repeat(1_200_000)]) expect(await expectError(() => sent(t.reference, owner, { image }))).toMatch(/screenshot/);
    expect(await sent(t.reference)).toBe("sent");
    expect((await plan()).status).toBe("trial");
    expect(await expectError(() => start())).toMatch(/still checking/);
    expect(await decide(t.reference, true)).toBe("paid");
    const first = await plan();
    expect(first).toMatchObject({ status: "active", plan_code: "yearly" });
    expect(first.d).toBeGreaterThan(365 + 13);
    expect(await decide(t.reference, true)).toBe("paid");
    expect(await decide(t.reference, false, "mistake")).toBe("paid");
    expect((await plan()).d).toBeCloseTo(first.d, 2);
  });

  it("gives nobody else a way to confirm, claim or edit", async () => {
    const t = await start();
    for (const who of [owner, staff]) expect(await expectError(() => decide(t.reference, true, null, who))).toMatch(/forbidden/);
    expect(await expectError(() => start("monthly", staff))).toMatch(/only the owner/);
    expect(await expectError(() => sent(t.reference, staff))).toMatch(/only the owner/);
    const stranger = await createUser(db, `tz${n}@x.test`, "Stranger");
    expect(await expectError(() => sent(t.reference, stranger))).toMatch(/only the owner/);
    for (const sql of [
      "update plan_payments set status='paid'", "select * from plan_bank", "select * from plan_proofs", "update plan_bank set account_number='9999999999'",
      `select settle_plan_payment('${t.reference}','success',500000,'NGN')`,
    ]) expect(await expectError(() => asUser(db, owner, () => db.exec(sql))), sql).toMatch(/permission denied/);
    expect(await expectError(() => asUser(db, owner, () => db.exec(`update profiles set is_super_admin=true where id='${owner}'`)))).toMatch(/row-level security/);
    await db.query("delete from profiles where id=$1", [stranger]);
    expect(await expectError(() => asUser(db, stranger, () => db.exec(`insert into profiles(id,email,is_super_admin) values('${stranger}','z@x.test',true)`)))).toMatch(/row-level security/);
    expect((await plan()).status).toBe("trial");
  });

  it("keeps recording open for 2 days while a transfer is checked", async () => {
    await ended(20);
    const t = await start();
    expect(await expectError(spend)).toMatch(OFF);
    await sent(t.reference);
    await spend();
    const limit = await asUser(db, staff, () => one<{ r: { stopped: boolean; checking: boolean } }>("select plan_limit($1) r", [biz]));
    expect(limit.r).toMatchObject({ stopped: false, checking: true });
    await db.query("update plan_payments set sent_at=now()-interval '3 days' where reference=$1", [t.reference]);
    expect(await expectError(spend)).toMatch(OFF);
    await decide(t.reference, true);
    await spend();
  });

  it("does not reward a false claim, and can correct a wrong refusal", async () => {
    await ended(20);
    const a = await start();
    await sent(a.reference);
    expect(await expectError(() => decide(a.reference, false))).toMatch(/say why/);
    expect(await decide(a.reference, false, "No transfer arrived")).toBe("failed");
    expect(await expectError(spend)).toMatch(OFF);
    const b = await start();
    expect(b.reference).toBe(a.reference);
    await sent(b.reference);
    expect(await expectError(spend)).toMatch(OFF);
    expect(await decide(a.reference, true)).toBe("paid");
    await spend();
  });

  it("shows the screenshot to the admin only, and never lets one transfer pay twice", async () => {
    const a = await start(), b = await start("yearly");
    await sent(a.reference, owner, { bank: "1000 04-25ab" + n });
    const look = (who: string) => asUser(db, who, async () => (await one<{ r: string }>("select plan_proof_image($1) r", [a.reference])).r);
    expect(await look(admin)).toBe(SHOT);
    expect(await expectError(() => look(owner))).toMatch(/forbidden/);
    await decide(a.reference, true);
    await sent(b.reference, owner, { bank: "10000425AB" + n });
    expect(await expectError(() => decide(b.reference, true))).toMatch(/cannot pay twice/);
    expect(await decide(b.reference, false, "That reference was used before")).toBe("failed");
  });
});
