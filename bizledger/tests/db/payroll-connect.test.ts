import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { addMember, asUser, createBusinessAs, createTestDb, createUser, expectError } from "./harness";

let db: PGlite;
let owner: string, manager: string, stranger: string;
let biz: string;

const as = async <T>(who: string, sql: string, params: unknown[] = []) =>
  asUser(db, who, async () => (await db.query<{ r: T }>(sql, params)).rows[0]?.r);
const expenses = () =>
  as<number>(owner, `select coalesce(sum(amount),0)::float as r from expenses where business_id=$1 and status='recorded'`, [biz]);

/** A request with an API key and nobody signed in. */
const ingest = async (hash: string, kind: string, ext: string, payload: unknown) => {
  await db.query(`select set_config('test.uid','',false)`);
  await db.exec(`set role anon`);
  try {
    return (await db.query<{ r: Record<string, unknown> }>(`select api_ingest($1,$2,$3,$4::jsonb) as r`, [hash, kind, ext, JSON.stringify(payload)])).rows[0].r;
  } finally {
    await db.exec(`reset role`);
  }
};

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "o@p.test", "Owner");
  manager = await createUser(db, "m@p.test", "Manager");
  stranger = await createUser(db, "s@p.test", "Stranger");
  biz = await createBusinessAs(db, owner, "Pay Shop", "services");
  await createBusinessAs(db, stranger, "Other Shop", "retail");
  await addMember(db, owner, biz, manager, "manager");
  for (const [n, s] of [["Ada", 80000], ["Bayo", 60000]] as const)
    await as(owner, `insert into employees (business_id,name,salary) values ($1,$2,$3) returning id as r`, [biz, n, s]);
});

describe("payroll", () => {
  it("hides salaries from managers and other businesses", async () => {
    for (const who of [manager, stranger])
      expect(await as<number>(who, `select count(*)::int as r from employees where business_id=$1`, [biz])).toBe(0);
    expect(await expectError(() => as(manager, `select prepare_payroll($1,'2026-03-05') as r`, [biz]))).toMatch(/owner role/);
  });

  it("is posted once as an expense, and reopens when that expense is voided", async () => {
    const run = await as<{ run_id: string; total: number }>(owner, `select prepare_payroll($1,'2026-03-05') as r`, [biz]);
    const again = await as<{ run_id: string; people: number }>(owner, `select prepare_payroll($1,'2026-03-28') as r`, [biz]);
    expect(again).toMatchObject({ run_id: run!.run_id, people: 2 });
    const item = await as<string>(owner, `select id as r from payroll_items where run_id=$1 and name='Ada'`, [run!.run_id]);
    await as(owner, `select update_payroll_item($1,$2,10000,5000,'Sunday work') as r`, [biz, item]);
    expect(await expectError(() => as(owner, `select update_payroll_item($1,$2,0,999999,null) as r`, [biz, item]))).toMatch(/more than the pay/);

    const before = await expenses();
    const paid = await as<{ total: number; expense_id: string }>(owner, `select mark_payroll_paid($1,$2) as r`, [biz, run!.run_id]);
    expect(Number(paid!.total)).toBe(145000);
    expect((await expenses())! - before!).toBe(145000);
    expect(await expectError(() => as(owner, `select mark_payroll_paid($1,$2) as r`, [biz, run!.run_id]))).toMatch(/already/);

    await as(owner, `select void_expense($1,$2,'wrong month') as r`, [biz, paid!.expense_id]);
    expect(await as(owner, `select status as r from payroll_runs where id=$1`, [run!.run_id])).toBe("draft");
  });
});

describe("repeating expenses", () => {
  it("post the next one only once", async () => {
    const e = await as<{ id: string }>(owner, `select record_expense($1,5000,null,'Internet','2026-01-31'::timestamptz,'monthly') as r`, [biz]);
    await as(manager, `select post_recurring_expense($1,$2) as r`, [biz, e!.id]);
    expect(await expectError(() => as(manager, `select post_recurring_expense($1,$2) as r`, [biz, e!.id]))).toMatch(/already/);
  });
});

describe("connections", () => {
  it("records a website order once, even when it is sent twice", async () => {
    await as(owner, `insert into api_keys (business_id,name,prefix,key_hash) values ($1,'Website','bl_x','hash1') returning id as r`, [biz]);
    const order = { items: [{ name: "Haircut", qty: 2, unit_price: 3500 }], customer_name: "Chi", paid: 5000 };
    const first = await ingest("hash1", "sale", "order-1", order);
    expect(Number(first.total)).toBe(7000);
    expect(first).not.toHaveProperty("gross_profit");
    expect(await ingest("hash1", "sale", "order-1", order)).toMatchObject({ duplicate: true, sale_id: first.sale_id });
    expect(await as<number>(owner, `select count(*)::int as r from sales where business_id=$1`, [biz])).toBe(1);
    expect(await as<number>(owner, `select (original_amount-amount_paid)::float as r from debts where business_id=$1`, [biz])).toBe(2000);
  });

  it("refuses bad and revoked keys, and frees the order id after a failure", async () => {
    expect(await expectError(() => ingest("nope", "sale", "x", {}))).toMatch(/invalid api key/);
    expect(await expectError(() => ingest("hash1", "sale", "order-2", { items: [{ sku: "missing", qty: 1 }] }))).toMatch(/no product/);
    await ingest("hash1", "sale", "order-2", { items: [{ name: "Shave", unit_price: 1000 }] });
    await as(owner, `update api_keys set revoked_at=now() where key_hash='hash1' returning id as r`);
    expect(await expectError(() => ingest("hash1", "expense", "e1", { amount: 10 }))).toMatch(/invalid api key/);
  });

  describe("from a shop such as JOVAN", () => {
    let shop: string;
    const one = <T,>(sql: string) => as<T>(owner, sql, [shop]);
    const order = { items: [{ name: " ankara bag ", qty: 2, unit_price: 7500 }, { name: "Delivery", unit_price: 1500 }], discount: 500,
      paid: 16000, match_names: true, prices_include_tax: true, reference: "JV-1" };

    beforeAll(async () => {
      shop = await createBusinessAs(db, owner, "Jovan Shop", "retail");
      await one(`insert into api_keys (business_id,name,prefix,key_hash) values ($1,'JOVAN','bl_j','hashj') returning id as r`);
      await one(`insert into products (business_id,name,cost_price,selling_price,stock_qty,track_stock) values ($1,'Ankara Bag',4000,7000,3,true) returning id as r`);
    });
    const stock = () => one<number>(`select stock_qty::float as r from products where business_id=$1 and name='Ankara Bag'`);

    it("records the exact amount paid, takes stock down, and puts both back on a refund", async () => {
      expect(await ingest("hashj", "sale", "jovan:1", order)).toMatchObject({ total: 16000, amount_paid: 16000, payment_status: "paid" });
      expect(await one(`select notes as r from sales where business_id=$1`)).toBe("From JOVAN · JV-1");
      expect(await one(`select cost_total::float as r from sales where business_id=$1`)).toBe(8000);
      expect(await stock()).toBe(1);
      expect(await ingest("hashj", "cancel_sale", "jovan:1", {})).toMatchObject({ status: "void" });
      expect(await ingest("hashj", "cancel_sale", "jovan:1", {})).toMatchObject({ duplicate: true });
      expect(await stock()).toBe(3);
      expect(await one(`select count(*)::int as r from payments where business_id=$1 and voided_at is null`)).toBe(0);
    });

    it("leaves no balance owing at any tax rate, and never refuses for low stock", async () => {
      for (const [n, rate] of [7.5, 5, 12.345, 0].entries()) {
        await one(`update businesses set tax_rate=${rate} where id=$1 returning id as r`);
        const r = await ingest("hashj", "sale", `jovan:tax${n}`, { ...order, items: [{ name: "Ankara Bag", qty: 9, unit_price: 3333.33 }, { name: "Delivery", unit_price: 1500 }], paid: 30999.97 });
        expect(Math.abs(Number(r.total) - 30999.97)).toBeLessThan(0.011);
        expect(r.payment_status).toBe("paid");
      }
      expect(await stock()).toBe(3);
      expect(await one(`select count(*)::int as r from debts where business_id=$1`)).toBe(0);
    });

    it("cancels an expense it sent, and nothing else", async () => {
      await ingest("hashj", "expense", "fee:1", { amount: 750, description: "JOVAN commission" });
      expect(await ingest("hashj", "cancel_expense", "fee:1", {})).toMatchObject({ status: "void" });
      expect(await expectError(() => ingest("hashj", "cancel_sale", "never-sent", {}))).toMatch(/nothing has been recorded/);
      expect(await expectError(() => ingest("hash1", "cancel_sale", "jovan:1", {}))).toMatch(/invalid api key/);
    });
  });

  it("keeps keys away from managers", async () => {
    expect(await as<number>(manager, `select count(*)::int as r from api_keys`)).toBe(0);
  });
});

describe("spreadsheet import", () => {
  const imp = (who: string, kind: string, rows: unknown[]) =>
    as<{ imported: number; skipped: number }>(who, `select import_records($1,$2,$3::jsonb) as r`, [biz, kind, JSON.stringify(rows)]);

  it("keeps true repeats in one file and skips a second upload", async () => {
    const rows = [
      { date: "2026-02-01", description: "POS charge", amount: "50" },
      { date: "2026-02-01", description: "POS charge", amount: "50" },
    ];
    expect(await imp(manager, "expenses", rows)).toEqual({ imported: 2, skipped: 0 });
    expect(await imp(manager, "expenses", rows)).toEqual({ imported: 0, skipped: 2 });
  });

  it("saves nothing when one row is wrong, and says which", async () => {
    const before = await expenses();
    expect(await expectError(() => imp(manager, "expenses", [{ description: "ok", amount: "10" }, { description: "bad", amount: "0" }]))).toMatch(/Row 2/);
    expect(await expenses()).toBe(before);
  });

  it("covers every type, and staff lists are owner only", async () => {
    expect(await imp(manager, "products", [{ name: "Shampoo", price: "2500", cost: "1800", stock: "12" }, { name: "shampoo", price: "1" }])).toEqual({ imported: 1, skipped: 1 });
    expect(await imp(manager, "customers", [{ name: "Ngozi", phone: "0800" }])).toMatchObject({ imported: 1 });
    expect(await imp(manager, "sales", [{ date: "2026-02-02", description: "Old sale", amount: "900" }])).toMatchObject({ imported: 1 });
    expect(await imp(manager, "debts", [{ name: "Ngozi", amount: "400", due: "2026-04-01" }])).toMatchObject({ imported: 1 });
    expect(await imp(owner, "employees", [{ name: "Ada", salary: "1" }, { name: "Chidi", salary: "50000" }])).toEqual({ imported: 1, skipped: 1 });
    expect(await expectError(() => imp(manager, "employees", [{ name: "X", salary: "1" }]))).toMatch(/owner role/);
  });
});

describe("setting up", () => {
  it("loads the sample data", async () => {
    const shop = await createBusinessAs(db, stranger, "Sample Shop", "retail");
    expect(await as<{ status: string }>(stranger, `select seed_sample_data($1) as r`, [shop])).toMatchObject({ status: "seeded" });
    expect(await as<number>(stranger, `select count(*)::int as r from sales where business_id=$1`, [shop])).toBe(12);
    // Cash belongs to the day of the sale.
    expect(await as<number>(stranger, `select count(*)::int as r from payments p join sales s on s.id=p.sale_id where p.business_id=$1 and p.paid_at<>s.sold_at`, [shop])).toBe(0);
  });

  it("lets only the owner add a person, by email", async () => {
    const cashier = await createUser(db, "cash@p.test", "Cashier");
    const add = (who: string, email: string) => as(who, `select add_member_by_email($1,$2,'sales') as r`, [biz, email]);
    expect(await expectError(() => add(manager, "cash@p.test"))).toMatch(/forbidden/);
    expect(await expectError(() => add(owner, "nobody@p.test"))).toMatch(/sign up first/);
    await add(owner, "CASH@p.test");
    expect(await as(cashier, `select role as r from business_members where business_id=$1 and user_id=$2`, [biz, cashier])).toBe("sales");
  });

  it("counts AI replies against the daily limit", async () => {
    const turn = () => as(owner, `select take_bot_turn($1, 2) as r`, [biz]);
    expect([await turn(), await turn(), await turn()]).toEqual([true, true, false]);
  });
});
