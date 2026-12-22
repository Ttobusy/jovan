import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import {
  addMember,
  asUser,
  createBusinessAs,
  createTestDb,
  createUser,
  expectError,
} from "./harness";

/**
 * The security contract:
 *   1. One business can never see, change or delete another business's data.
 *   2. Cost prices and profit are unreadable by sales staff - enforced by the
 *      database, not by hiding a button.
 *   3. Records are voided, never deleted.
 */

let db: PGlite;
let alice: string;
let bob: string;
let carol: string;
let bizA: string;
let bizB: string;
let productA: string;
let productB: string;

beforeAll(async () => {
  db = await createTestDb();

  alice = await createUser(db, "alice@bizledger.test", "Alice Owner");
  bob = await createUser(db, "bob@bizledger.test", "Bob Owner");
  carol = await createUser(db, "carol@bizledger.test", "Carol Staff");

  bizA = await createBusinessAs(db, alice, "Alice Foods", "retail");
  bizB = await createBusinessAs(db, bob, "Bob Stores", "retail");

  // Carol is sales staff in Alice's business only.
  await addMember(db, alice, bizA, carol, "sales");

  productA = await asUser(db, alice, async () => {
    const r = await db.query<{ id: string }>(`select id from public.products where business_id = $1 limit 1`, [bizA]);
    return r.rows[0].id;
  });
  productB = await asUser(db, bob, async () => {
    const r = await db.query<{ id: string }>(`select id from public.products where business_id = $1 limit 1`, [bizB]);
    return r.rows[0].id;
  });
});

const countAs = async (userId: string, sql: string, params: unknown[] = []) =>
  asUser(db, userId, async () => {
    const r = await db.query<{ c: number }>(sql, params);
    return Number(r.rows[0]?.c ?? 0);
  });

describe("row level security: one business cannot reach another", () => {
  it("only returns the caller's own rows", async () => {
    const aliceSees = await countAs(
      alice,
      `select count(*)::int as c from public.products where business_id = $1`,
      [bizB],
    );
    expect(aliceSees).toBe(0);

    const bobTotal = await countAs(bob, `select count(*)::int as c from public.products`);
    const bobOwn = await countAs(
      bob,
      `select count(*)::int as c from public.products where business_id = $1`,
      [bizB],
    );
    expect(bobOwn).toBe(bobTotal);
    expect(bobTotal).toBeGreaterThan(0);
  });

  it("updates another business's rows as a no-op", async () => {
    const affected = await countAs(
      alice,
      `update public.products set name = 'hacked' where business_id = $1 returning 1 as c`,
      [bizB],
    );
    expect(affected).toBe(0);

    const name = await asUser(db, bob, async () => {
      const r = await db.query<{ name: string }>(`select name from public.products where id = $1`, [productB]);
      return r.rows[0].name;
    });
    expect(name).not.toBe("hacked");
  });

  it("refuses to insert a row that belongs to another business", async () => {
    const message = await expectError(() =>
      countAs(
        alice,
        `insert into public.products (business_id, name, selling_price)
         values ($1, 'Planted product', 100) returning 1 as c`,
        [bizB],
      ),
    );
    expect(message).toMatch(/row-level security|violates/i);
  });

  it("cannot delete sales - records are voided, never erased", async () => {
    const deleted = await countAs(alice, `delete from public.sales returning 1 as c`);
    expect(deleted).toBe(0);
  });

  it("hides another business's sales, expenses, debts and audit trail", async () => {
    for (const table of ["sales", "expenses", "debts", "payments", "audit_logs", "purchases"]) {
      const seen = await countAs(
        alice,
        `select count(*)::int as c from public.${table} where business_id = $1`,
        [bizB],
      );
      expect(seen, `${table} leaked across tenants`).toBe(0);
    }
  });

  it("blocks cross-tenant reads of the business row itself", async () => {
    const seen = await countAs(
      alice,
      `select count(*)::int as c from public.businesses where id = $1`,
      [bizB],
    );
    expect(seen).toBe(0);
  });

  it("hides another business's subscription from its owner", async () => {
    const seen = await countAs(
      alice,
      `select count(*)::int as c from public.subscriptions where business_id = $1`,
      [bizB],
    );
    expect(seen).toBe(0);
  });

  it("refuses reporting RPCs for a business you do not belong to", async () => {
    const message = await expectError(() =>
      asUser(db, alice, async () => {
        await db.query(`select public.dashboard_summary($1::uuid, now() - interval '30 days', now())`, [bizB]);
      }),
    );
    expect(message).toMatch(/not a member/i);
  });
});

describe("column level security: cost prices and profit", () => {
  it("nobody's browser client can select cost_price directly", async () => {
    for (const user of [alice, carol]) {
      const message = await expectError(() =>
        asUser(db, user, async () => {
          await db.query(`select cost_price from public.products limit 1`);
        }),
      );
      expect(message).toMatch(/permission denied/i);
    }
  });

  it("hides the cost snapshot on sale lines too", async () => {
    const message = await expectError(() =>
      asUser(db, alice, async () => {
        await db.query(`select unit_cost from public.sale_items limit 1`);
      }),
    );
    expect(message).toMatch(/permission denied/i);
  });

  it("still lets everyone read selling prices and stock", async () => {
    const rows = await asUser(db, carol, async () => {
      const r = await db.query<{ n: number }>(`select count(*)::int as n from public.products`);
      return r.rows[0].n;
    });
    expect(rows).toBeGreaterThan(0);
  });

  it("profit reports raise for sales staff inside the database", async () => {
    for (const fn of ["profit_and_loss", "cash_flow", "best_sellers", "expense_breakdown"]) {
      const message = await expectError(() =>
        asUser(db, carol, async () => {
          await db.query(`select public.${fn}($1::uuid, now() - interval '30 days', now())`, [bizA]);
        }),
      );
      expect(message, `${fn} must refuse sales staff`).toMatch(/forbidden|requires the manager role/i);
    }
  });

  it("dashboard hides profit figures from sales staff but keeps sales numbers", async () => {
    const summary = await asUser(db, carol, async () => {
      const r = await db.query<Record<string, unknown>>(
        `select public.dashboard_summary($1::uuid, now() - interval '30 days', now())`,
        [bizA],
      );
      return r.rows[0].dashboard_summary as Record<string, unknown>;
    });

    expect(summary.role).toBe("sales");
    expect(summary.gross_profit).toBeNull();
    expect(summary.net_profit).toBeNull();
    expect(summary.expenses_total).toBeNull();
    expect(summary.cost_of_goods).toBeNull();
    expect(Number(summary.sales_total)).toBeGreaterThanOrEqual(0);
  });

  it("shows the same profit figures to the owner", async () => {
    const summary = await asUser(db, alice, async () => {
      const r = await db.query<Record<string, unknown>>(
        `select public.dashboard_summary($1::uuid, now() - interval '30 days', now())`,
        [bizA],
      );
      return r.rows[0].dashboard_summary as Record<string, unknown>;
    });
    expect(summary.role).toBe("owner");
    expect(summary.gross_profit).not.toBeNull();
  });
});

describe("role permissions on the server", () => {
  it("sales staff cannot record expenses", async () => {
    const message = await expectError(() =>
      asUser(db, carol, async () => {
        await db.query(`select public.record_expense($1::uuid, 1000, null, 'nope', now(), 'none', null, null)`, [bizA]);
      }),
    );
    expect(message).toMatch(/manager role required/i);
  });

  it("sales staff cannot change business settings", async () => {
    const affected = await countAs(
      carol,
      `update public.businesses set name = 'Carol Rules' where id = $1 returning 1 as c`,
      [bizA],
    );
    expect(affected).toBe(0);
  });

  it("sales staff cannot void a sale", async () => {
    const saleId = await asUser(db, alice, async () => {
      const r = await db.query<{ id: string }>(`select id from public.sales where business_id = $1 limit 1`, [bizA]);
      return r.rows[0]?.id;
    });

    if (saleId) {
      const message = await expectError(() =>
        asUser(db, carol, async () => {
          await db.query(`select public.void_sale($1::uuid, $2::uuid, 'test')`, [bizA, saleId]);
        }),
      );
      expect(message).toMatch(/manager role required/i);
    }
  });

  it("sales staff cannot manage the team", async () => {
    const message = await expectError(() =>
      asUser(db, carol, async () => {
        await db.query(
          `insert into public.business_members (business_id, user_id, role) values ($1, $2, 'owner')`,
          [bizA, bob],
        );
      }),
    );
    expect(message).toMatch(/row-level security|violates/i);
  });

  it("the owner can manage the team", async () => {
    const inserted = await countAs(
      alice,
      `insert into public.business_members (business_id, user_id, role)
       values ($1, $2, 'manager') returning 1 as c`,
      [bizA, bob],
    );
    expect(inserted).toBe(1);
    // clean up so other tests keep their expectations
    await asUser(db, alice, async () => {
      await db.query(`delete from public.business_members where business_id = $1 and user_id = $2`, [bizA, bob]);
    });
  });

  it("records are voided rather than deleted", async () => {
    // Make a sale to void.
    const setup = await asUser(db, alice, async () => {
      const product = await db.query<{ id: string }>(
        `insert into public.products (business_id, name, type, cost_price, selling_price, track_stock, stock_qty, low_stock_threshold)
         values ($1, 'Voidable', 'product', 100, 250, true, 10, 2)
         returning id`,
        [bizA],
      );
      const sale = await db.query<{ record_sale: { sale_id: string } }>(
        `select public.record_sale($1::uuid, $2::jsonb, null, null, 0, now(), null, $3::jsonb)`,
        [
          bizA,
          JSON.stringify([{ product_id: product.rows[0].id, qty: 1, unit_price: 250, name: "Voidable" }]),
          JSON.stringify([{ amount: 250, method_name: "Cash", method_kind: "cash" }]),
        ],
      );
      const raw = sale.rows[0].record_sale;
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      return parsed.sale_id as string;
    });

    const result = await asUser(db, alice, async () => {
      const r = await db.query<{ void_sale: { status: string } }>(
        `select public.void_sale($1::uuid, $2::uuid, 'customer changed mind')`,
        [bizA, setup],
      );
      return r.rows[0].void_sale;
    });
    expect(result.status).toBe("void");

    const audit = await asUser(db, alice, async () => {
      const r = await db.query<{ c: number }>(
        `select count(*)::int as c from public.audit_logs
          where business_id = $1 and table_name = 'sales' and record_id = $2 and action = 'void'`,
        [bizA, setup],
      );
      return Number(r.rows[0].c);
    });
    expect(audit).toBe(1);

    // the row is still there, just marked void
    const stillThere = await asUser(db, alice, async () => {
      const r = await db.query<{ status: string }>(`select status from public.sales where id = $1`, [setup]);
      return r.rows[0].status;
    });
    expect(stillThere).toBe("void");
  });

  it("never allows a hard delete of an expense", async () => {
    const deleted = await countAs(alice, `delete from public.expenses returning 1 as c`);
    expect(deleted).toBe(0);
  });
});
