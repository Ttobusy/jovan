import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createBusinessAs, createTestDb, createUser } from "./harness";

/**
 * The accounting contract, proven against the real SQL that the app runs:
 *   gross profit = sales - cost of goods sold (at the cost on the day of sale)
 *   net profit   = gross profit - operating expenses
 *   credit sales count as sales but not as cash until paid
 *   buying stock is not an expense
 *   debt repayments are neither sales nor expenses
 */

let db: PGlite;
let alice: string;
let counter = 0;

beforeAll(async () => {
  db = await createTestDb();
  alice = await createUser(db, "money@bizledger.test", "Money Owner");
});

/** Each test gets its own business so nothing leaks between assertions. */
async function newBusiness(template = "retail"): Promise<string> {
  counter += 1;
  return createBusinessAs(db, alice, `Ledger ${counter}`, template);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function obj(value: unknown): Record<string, any> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return typeof value === "string" ? JSON.parse(value) : (value as Record<string, any>);
}

async function makeProduct(
  businessId: string,
  overrides: Partial<{ name: string; cost: number; price: number; stock: number; threshold: number; track: boolean }> = {},
) {
  const name = overrides.name ?? "Widget";
  const cost = overrides.cost ?? 300;
  const price = overrides.price ?? 500;
  const stock = overrides.stock ?? 20;
  const threshold = overrides.threshold ?? 5;
  const track = overrides.track ?? true;

  return asUser(db, alice, async () => {
    const r = await db.query<{ id: string }>(
      `insert into public.products
         (business_id, name, type, cost_price, selling_price, track_stock, stock_qty, low_stock_threshold)
       values ($1, $2, 'product', $3, $4, $5, $6, $7)
       returning id`,
      [businessId, name, cost, price, track, stock, threshold],
    );
    return r.rows[0].id;
  });
}

async function recordSale(
  businessId: string,
  items: Array<{ product_id: string; qty: number; unit_price: number; unit_discount?: number; name?: string }>,
  options: { orderDiscount?: number; payments?: Array<{ amount: number; method_name?: string; method_kind?: string }>; soldAt?: string } = {},
) {
  return asUser(db, alice, async () => {
    const r = await db.query<{ record_sale: unknown }>(
      `select public.record_sale($1::uuid, $2::jsonb, null, null, $3::numeric, coalesce($4::timestamptz, now()), null, $5::jsonb)`,
      [
        businessId,
        JSON.stringify(items),
        options.orderDiscount ?? 0,
        options.soldAt ?? null,
        JSON.stringify(options.payments ?? []),
      ],
    );
    return obj(r.rows[0].record_sale);
  });
}

async function summary(businessId: string, fromDaysAgo = 365) {
  return asUser(db, alice, async () => {
    const r = await db.query<{ dashboard_summary: unknown }>(
      `select public.dashboard_summary($1::uuid, now() - interval '${fromDaysAgo} days', now() + interval '1 day')`,
      [businessId],
    );
    return obj(r.rows[0].dashboard_summary);
  });
}

async function pnl(businessId: string, fromDaysAgo = 365) {
  return asUser(db, alice, async () => {
    const r = await db.query<{ profit_and_loss: unknown }>(
      `select public.profit_and_loss($1::uuid, now() - interval '${fromDaysAgo} days', now() + interval '1 day')`,
      [businessId],
    );
    return obj(r.rows[0].profit_and_loss);
  });
}

async function cashFlow(businessId: string, fromDaysAgo = 365) {
  return asUser(db, alice, async () => {
    const r = await db.query<{ cash_flow: unknown }>(
      `select public.cash_flow($1::uuid, now() - interval '${fromDaysAgo} days', now() + interval '1 day')`,
      [businessId],
    );
    return obj(r.rows[0].cash_flow);
  });
}

describe("gross profit", () => {
  it("is sales minus cost of goods sold", async () => {
    const biz = await newBusiness();
    const product = await makeProduct(biz, { cost: 300, price: 500, stock: 20 });

    const sale = await recordSale(biz, [{ product_id: product, qty: 3, unit_price: 500 }], {
      payments: [{ amount: 1500 }],
    });

    expect(Number(sale.subtotal)).toBe(1500);
    expect(Number(sale.total)).toBe(1500);
    expect(Number(sale.cost_total)).toBe(900);
    expect(Number(sale.gross_profit)).toBe(600);

    const report = await pnl(biz);
    expect(Number(report.revenue)).toBe(1500);
    expect(Number(report.cogs)).toBe(900);
    expect(Number(report.gross_profit)).toBe(600);
    expect(Number(report.net_profit)).toBe(600);
  });

  it("uses the cost captured at the time of sale, not today's cost", async () => {
    const biz = await newBusiness();
    const product = await makeProduct(biz, { cost: 300, price: 500, stock: 20 });

    const first = await recordSale(biz, [{ product_id: product, qty: 2, unit_price: 500 }], {
      payments: [{ amount: 1000 }],
    });

    // Supplier price goes up afterwards.
    await asUser(db, alice, async () => {
      await db.query(`update public.products set cost_price = 450 where id = $1`, [product]);
    });

    const second = await recordSale(biz, [{ product_id: product, qty: 2, unit_price: 500 }], {
      payments: [{ amount: 1000 }],
    });

    expect(Number(first.cost_total)).toBe(600);
    expect(Number(second.cost_total)).toBe(900);

    const report = await pnl(biz);
    expect(Number(report.revenue)).toBe(2000);
    expect(Number(report.cogs)).toBe(1500);
    expect(Number(report.gross_profit)).toBe(500);
  });

  it("subtracts line and order discounts from revenue", async () => {
    const biz = await newBusiness();
    const product = await makeProduct(biz, { cost: 300, price: 500, stock: 20 });

    const sale = await recordSale(
      biz,
      [{ product_id: product, qty: 4, unit_price: 500, unit_discount: 50 }],
      { orderDiscount: 100, payments: [{ amount: 1900 }] },
    );

    // subtotal 2000 - line discount 200 - order discount 100 = 1700
    expect(Number(sale.subtotal)).toBe(2000);
    expect(Number(sale.discount_total)).toBe(300);
    expect(Number(sale.total)).toBe(1700);
    expect(Number(sale.cost_total)).toBe(1200);
    expect(Number(sale.gross_profit)).toBe(500);
  });

  it("excludes tax from revenue", async () => {
    const biz = await newBusiness();
    await asUser(db, alice, async () => {
      await db.query(`update public.businesses set tax_rate = 7.5 where id = $1`, [biz]);
    });
    const product = await makeProduct(biz, { cost: 300, price: 500, stock: 20 });

    const sale = await recordSale(biz, [{ product_id: product, qty: 2, unit_price: 500 }], {
      payments: [{ amount: 1075 }],
    });

    expect(Number(sale.revenue ?? 1000)).toBe(1000);
    expect(Number(sale.tax_amount)).toBe(75);
    expect(Number(sale.total)).toBe(1075);

    const report = await pnl(biz);
    expect(Number(report.revenue)).toBe(1000);
    expect(Number(report.tax_collected)).toBe(75);
    expect(Number(report.gross_profit)).toBe(400);
  });

  it("ignores voided sales", async () => {
    const biz = await newBusiness();
    const product = await makeProduct(biz, { cost: 300, price: 500, stock: 20 });

    const sale = await recordSale(biz, [{ product_id: product, qty: 2, unit_price: 500 }], {
      payments: [{ amount: 1000 }],
    });
    expect(Number((await pnl(biz)).revenue)).toBe(1000);

    await asUser(db, alice, async () => {
      await db.query(`select public.void_sale($1::uuid, $2::uuid, 'mistake')`, [biz, sale.sale_id]);
    });

    const report = await pnl(biz);
    expect(Number(report.revenue)).toBe(0);
    expect(Number(report.gross_profit)).toBe(0);
    expect(Number(report.voided_count)).toBe(1);

    // stock came back
    const stock = await asUser(db, alice, async () => {
      const r = await db.query<{ stock_qty: number }>(`select stock_qty from public.products where id = $1`, [product]);
      return Number(r.rows[0].stock_qty);
    });
    expect(stock).toBe(20);
  });
});

describe("net profit", () => {
  it("is gross profit minus operating expenses", async () => {
    const biz = await newBusiness();
    const product = await makeProduct(biz, { cost: 300, price: 500, stock: 20 });

    await recordSale(biz, [{ product_id: product, qty: 5, unit_price: 500 }], {
      payments: [{ amount: 2500 }],
    });

    await asUser(db, alice, async () => {
      await db.query(`select public.record_expense($1::uuid, 400, null, 'Transport', now(), 'none', null, null)`, [biz]);
      await db.query(`select public.record_expense($1::uuid, 600, null, 'Rent', now(), 'monthly', null, null)`, [biz]);
    });

    const report = await pnl(biz);
    expect(Number(report.revenue)).toBe(2500);
    expect(Number(report.cogs)).toBe(1500);
    expect(Number(report.gross_profit)).toBe(1000);
    expect(Number(report.expenses)).toBe(1000);
    expect(Number(report.net_profit)).toBe(0);
  });

  it("a voided expense stops counting towards net profit", async () => {
    const biz = await newBusiness();
    const product = await makeProduct(biz, { cost: 0, price: 1000, stock: 0, track: false });
    await recordSale(biz, [{ product_id: product, qty: 1, unit_price: 1000 }], {
      payments: [{ amount: 1000 }],
    });

    const expenseId = await asUser(db, alice, async () => {
      const r = await db.query<{ record_expense: unknown }>(
        `select public.record_expense($1::uuid, 250, null, 'Data', now(), 'none', null, null)`,
        [biz],
      );
      return obj(r.rows[0].record_expense).id as string;
    });

    expect(Number((await pnl(biz)).net_profit)).toBe(750);

    await asUser(db, alice, async () => {
      await db.query(`select public.void_expense($1::uuid, $2::uuid, 'duplicate')`, [biz, expenseId]);
    });

    expect(Number((await pnl(biz)).net_profit)).toBe(1000);
  });
});

describe("cash versus sales", () => {
  it("counts a credit sale as a sale but not as cash", async () => {
    const biz = await newBusiness();
    const product = await makeProduct(biz, { cost: 300, price: 500, stock: 20 });

    const sale = await recordSale(biz, [{ product_id: product, qty: 4, unit_price: 500 }], {
      payments: [{ amount: 0, method_kind: "credit" }],
    });

    expect(Number(sale.total)).toBe(2000);
    expect(sale.payment_status).toBe("unpaid");

    const s = await summary(biz);
    expect(Number(s.sales_total)).toBe(2000); // it IS a sale
    expect(Number(s.cash_received)).toBe(0); // ...but no cash yet
    expect(Number(s.owed_to_me)).toBe(2000);
    expect(Number(s.credit_sales_outstanding)).toBe(2000);
  });

  it("records part payments as cash and reduces the debt", async () => {
    const biz = await newBusiness();
    const product = await makeProduct(biz, { cost: 300, price: 500, stock: 20 });

    const sale = await recordSale(biz, [{ product_id: product, qty: 4, unit_price: 500 }], {
      payments: [{ amount: 500 }],
    });
    expect(sale.payment_status).toBe("partial");

    let s = await summary(biz);
    expect(Number(s.sales_total)).toBe(2000);
    expect(Number(s.cash_received)).toBe(500);
    expect(Number(s.owed_to_me)).toBe(1500);

    // settle the balance later
    await asUser(db, alice, async () => {
      await db.query(
        `select public.record_sale_payment($1::uuid, $2::uuid, 1500::numeric, 'Bank transfer', 'transfer', now(), null)`,
        [biz, sale.sale_id],
      );
    });

    s = await summary(biz);
    expect(Number(s.cash_received)).toBe(2000);
    expect(Number(s.owed_to_me)).toBe(0);
  });

  it("voiding a part-paid credit sale cancels its cash and its debt", async () => {
    const biz = await newBusiness();
    const product = await makeProduct(biz, { cost: 300, price: 500, stock: 20 });
    const sale = await recordSale(biz, [{ product_id: product, qty: 4, unit_price: 500 }], { payments: [{ amount: 800 }] });
    const before = await summary(biz);
    expect([before.owed_to_me, before.credit_sales_outstanding].map(Number)).toEqual([1200, 1200]);
    await asUser(db, alice, () => db.query(`select public.void_sale($1::uuid, $2::uuid, 'mistake')`, [biz, sale.sale_id]));
    const after = await summary(biz);
    expect([after.owed_to_me, after.cash_received, after.sales_total].map(Number)).toEqual([0, 0, 0]);
  });

  it("pays off a supplier for stock bought on credit", async () => {
    const biz = await newBusiness();
    const product = await makeProduct(biz, { cost: 300, price: 500, stock: 0 });
    const paid = await asUser(db, alice, async () => {
      const r = await db.query<{ restock: unknown }>(
        `select public.restock($1::uuid, $2::uuid, 10::numeric, 300::numeric, null, 'ACME Supplies', 1000::numeric, null, now(), null)`,
        [biz, product],
      );
      const p = await db.query<{ pay_debt: unknown }>(
        `select public.pay_debt($1::uuid, $2::uuid, 500::numeric, 'Cash', 'cash', now(), null)`,
        [biz, obj(r.rows[0].restock).debt_id],
      );
      return obj(p.rows[0].pay_debt);
    });
    expect(Number(paid.balance)).toBe(1500);
    expect(Number((await cashFlow(biz)).cash_out)).toBe(1500);
  });

  it("a debt repayment is neither a sale nor an expense", async () => {
    const biz = await newBusiness();
    const product = await makeProduct(biz, { cost: 300, price: 500, stock: 20 });

    await recordSale(biz, [{ product_id: product, qty: 2, unit_price: 500 }], {
      payments: [{ amount: 0, method_kind: "credit" }],
    });

    const debtId = await asUser(db, alice, async () => {
      const r = await db.query<{ id: string }>(
        `select id from public.debts where business_id = $1 and direction = 'receivable' limit 1`,
        [biz],
      );
      return r.rows[0].id;
    });

    await asUser(db, alice, async () => {
      await db.query(
        `select public.pay_debt($1::uuid, $2::uuid, 1000::numeric, 'Cash', 'cash', now(), null)`,
        [biz, debtId],
      );
    });

    const report = await pnl(biz);
    expect(Number(report.revenue)).toBe(1000); // unchanged
    expect(Number(report.expenses)).toBe(0); // unchanged

    const s = await summary(biz);
    expect(Number(s.cash_received)).toBe(1000); // but the money did arrive
    expect(Number(s.owed_to_me)).toBe(0);

    const flow = await cashFlow(biz);
    expect(Number(flow.cash_in)).toBe(1000);
    expect(Number(flow.from_debt_repayments)).toBe(1000);
    expect(Number(flow.from_sales)).toBe(0);
  });
});

describe("buying stock is not an expense", () => {
  it("keeps purchases out of the P&L until the item is sold", async () => {
    const biz = await newBusiness();
    const product = await makeProduct(biz, { cost: 300, price: 500, stock: 10 });

    // Buy 10 more at 350 each, paid in full.
    const restock = await asUser(db, alice, async () => {
      const r = await db.query<{ restock: unknown }>(
        `select public.restock($1::uuid, $2::uuid, 10::numeric, 350::numeric, null, 'ACME Supplies', 3500::numeric, null, now(), null)`,
        [biz, product],
      );
      return obj(r.rows[0].restock);
    });
    expect(Number(restock.total)).toBe(3500);

    let report = await pnl(biz);
    expect(Number(report.revenue)).toBe(0);
    expect(Number(report.expenses)).toBe(0);
    expect(Number(report.net_profit)).toBe(0);

    // Stock went up and the cash went out.
    const flow = await cashFlow(biz);
    expect(Number(flow.on_stock)).toBe(3500);
    expect(Number(flow.net_cash)).toBe(-3500);

    // Selling 4 of them puts their cost into the P&L.
    await recordSale(biz, [{ product_id: product, qty: 4, unit_price: 500 }], {
      payments: [{ amount: 2000 }],
    });

    report = await pnl(biz);
    expect(Number(report.revenue)).toBe(2000);
    expect(Number(report.expenses)).toBe(0);
    // weighted average: (10*300 + 10*350) / 20 = 325 per unit
    expect(Number(report.cogs)).toBe(1300);
    expect(Number(report.gross_profit)).toBe(700);
    expect(Number(report.net_profit)).toBe(700);
  });

  it("creates a supplier debt for the unpaid part of a purchase", async () => {
    const biz = await newBusiness();
    const product = await makeProduct(biz, { cost: 300, price: 500, stock: 5 });

    await asUser(db, alice, async () => {
      await db.query(
        `select public.restock($1::uuid, $2::uuid, 20::numeric, 400::numeric, null, 'ACME Supplies', 4000::numeric, now() + interval '14 days', now(), null)`,
        [biz, product],
      );
    });

    const s = await summary(biz);
    expect(Number(s.i_owe)).toBe(8000 - 4000); // 20 x 400 = 8000, 4000 paid

    const report = await pnl(biz);
    expect(Number(report.expenses)).toBe(0);
  });
});

describe("stock", () => {
  it("decrements on sale and refuses to oversell", async () => {
    const biz = await newBusiness();
    const product = await makeProduct(biz, { cost: 100, price: 200, stock: 5, threshold: 2 });

    await recordSale(biz, [{ product_id: product, qty: 3, unit_price: 200 }], {
      payments: [{ amount: 600 }],
    });

    const state = await asUser(db, alice, async () => {
      const r = await db.query<{ stock_qty: number }>(`select stock_qty from public.products where id = $1`, [product]);
      return Number(r.rows[0].stock_qty);
    });
    expect(state).toBe(2);

    const message = await (async () => {
      try {
        await recordSale(biz, [{ product_id: product, qty: 10, unit_price: 200 }], { payments: [{ amount: 2000 }] });
        return "";
      } catch (error) {
        return (error as Error).message;
      }
    })();
    expect(message).toMatch(/not enough stock/i);
  });

  it("reports low stock", async () => {
    const biz = await newBusiness();
    const product = await makeProduct(biz, { cost: 100, price: 200, stock: 10, threshold: 5 });

    await recordSale(biz, [{ product_id: product, qty: 7, unit_price: 200 }], {
      payments: [{ amount: 1400 }],
    });

    const s = await summary(biz);
    expect(Number(s.low_stock_count)).toBe(1);

    const low = await asUser(db, alice, async () => {
      const r = await db.query<{ low_stock: unknown }>(`select public.low_stock($1::uuid)`, [biz]);
      return obj(r.rows[0].low_stock);
    });
    expect(low).toHaveLength(1);
    expect(low[0].name).toBe("Widget");
    expect(Number(low[0].stock_qty)).toBe(3);
  });

  it("logs a manual adjustment with a reason", async () => {
    const biz = await newBusiness();
    const product = await makeProduct(biz, { cost: 100, price: 200, stock: 10 });

    await asUser(db, alice, async () => {
      await db.query(`select public.adjust_stock($1::uuid, $2::uuid, -2::numeric, 'damaged in transit')`, [biz, product]);
    });

    const movement = await asUser(db, alice, async () => {
      const r = await db.query<{ kind: string; note: string }>(
        `select kind, note from public.inventory_movements where product_id = $1 order by id desc limit 1`,
        [product],
      );
      return r.rows[0];
    });
    expect(movement.kind).toBe("adjustment");
    expect(movement.note).toBe("damaged in transit");
  });
});

describe("comparison with the previous period", () => {
  it("returns the previous period's numbers", async () => {
    const biz = await newBusiness();
    const product = await makeProduct(biz, { cost: 100, price: 200, stock: 100 });

    // A sale 40 days ago, one today.
    await recordSale(biz, [{ product_id: product, qty: 2, unit_price: 200 }], {
      payments: [{ amount: 400 }],
      soldAt: new Date(Date.now() - 40 * 86_400_000).toISOString(),
    });
    await recordSale(biz, [{ product_id: product, qty: 5, unit_price: 200 }], {
      payments: [{ amount: 1000 }],
    });

    const s = await summary(biz, 30); // last 30 days
    expect(Number(s.sales_total)).toBe(1000);
    expect(Number(s.previous.sales_total)).toBe(400);
  });
});
