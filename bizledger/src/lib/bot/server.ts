import "server-only";
import type { BusinessContext } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import { can } from "@/lib/permissions";
import { allRows } from "@/lib/supabase/all-rows";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_DASHBOARD_CARDS, type DashboardSummary } from "@/lib/types";
import { periodName } from "./propose";
import { runForm } from "./forms";
import { currentPeriod, rangeOf } from "./range";
import { MORE_TOOLS, type Args, type BookTool, type BotBackend, type MoreTool, type PayrollView } from "./types";

type Db = Awaited<ReturnType<typeof createClient>>;

function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}


/**
 * The bot acting for a signed-in person. Every read and write goes through
 * that person's own database session, so the bot can never see or do more
 * than they can.
 */
export function serverBackend(context: BusinessContext, db: Db): BotBackend {
  const business = context.business.id;
  const currency = context.business.currency;
  const money = (n: number) => formatMoney(n, { currency, compactDecimals: true });
  const rpc = async (fn: string, args: Args) => check(await db.rpc(fn, { p_business_id: business, ...args })) as Record<string, unknown>;

  return {
    currency,
    businessName: context.business.name,
    canSeeMoney: can(context.role, "expenses.view"),
    canSeePayroll: can(context.role, "payroll.manage"),

    allows: (capability) => can(context.role, capability),

    async find(kind) {
      const mine = <T extends string>(table: string, columns: T) => db.from(table).select(columns).eq("business_id", business);
      const rows = <T>(r: { data: T[] | null; error: { message: string } | null }) => (check(r) ?? []) as unknown as Args[];
      const named = (list: Args[], name: (r: Args) => unknown) => list.map((r) => ({ ...r, id: String(r.id), name: String(name(r)) }));
      switch (kind) {
        case "products":
          return named(
            rows(await allRows(mine("products", "id, name, sku, type, category_id, unit_id, selling_price, track_stock, stock_qty, low_stock_threshold, is_active").order("name").order("id"))),
            (r) => r.name,
          ).map((r: Args & { id: string; name: string }) => ({ ...r, selling_price: Number(r.selling_price), low_stock_threshold: Number(r.low_stock_threshold) }));
        case "sales":
          return named(rows(await mine("sales", "id, invoice_no, customer:customer_name, total, at:sold_at").eq("status", "completed").order("sold_at", { ascending: false }).limit(200)), (r) => r.invoice_no);
        case "expenses":
          return named(rows(await mine("expenses", "id, description, category:category_name, amount, at:spent_at").eq("status", "recorded").order("created_at", { ascending: false }).limit(200)), (r) => r.description ?? r.category ?? "Expense");
        case "receivables":
        case "payables":
          return named(
            rows(await mine("debts", "id, party_name, phone:party_phone, original_amount, amount_paid, due:due_date").eq("direction", kind === "payables" ? "payable" : "receivable").neq("status", "settled").is("voided_at", null).order("incurred_at").limit(300)),
            (r) => r.party_name,
          ).map((r: Args & { id: string; name: string }) => ({ ...r, balance: Number(r.original_amount) - Number(r.amount_paid) }));
        case "staff":
          return named(rows(await mine("employees", "id, name, job_title, phone, salary").eq("is_active", true).order("name")), (r) => r.name).map((r: Args & { id: string; name: string }) => ({ ...r, salary: Number(r.salary) }));
        case "team": {
          const members = rows(await mine("business_members", "id:user_id, role").order("created_at"));
          const people = rows(await db.from("profiles").select("id, full_name, email").in("id", members.map((m) => String(m.id))));
          return named(members.map((m) => ({ ...m, ...people.find((p) => p.id === m.id) })), (r) => r.full_name || r.email || "Team member");
        }
        case "expense_category":
        case "product_category":
          return named(rows(await mine("categories", "id, name, kind, archived").eq("kind", kind === "expense_category" ? "expense" : "product").order("name")), (r) => r.name);
        case "unit":
          return named(rows(await mine("units", "id, name").order("name")), (r) => r.name);
        case "payment_method":
          return named(rows(await mine("payment_methods", "id, name, kind, enabled").order("sort_order")), (r) => r.name);
        case "business":
          return named(rows(await db.from("businesses").select("id, name, currency, currency_symbol, tax_rate, brand_color, logo_url, receipt_footer").eq("id", business)), (r) => r.name);
        case "features": {
          const modules = (context.business.modules ?? {}) as unknown as Record<string, boolean>;
          const cards = (context.business.dashboard_cards ?? []) as string[];
          return [{ id: business, name: "features", sections: ["sales", "expenses", "inventory", "debts", "reports"].filter((k) => modules[k] !== false), cards: cards.length ? cards : [...DEFAULT_DASHBOARD_CARDS] }];
        }
      }
    },

    async bestSellers() {
      const range = rangeOf("month");
      const list = (await rpc("best_sellers", { p_from: range.from, p_to: range.to, p_limit: 5 })) as unknown;
      const found = (Array.isArray(list) ? list : []) as Args[];
      return found.map((r) => ({ name: String(r.name), qty: Number(r.qty ?? r.qty_sold), revenue: Number(r.revenue) }));
    },

    async summary(period) {
      const range = rangeOf(period);
      const s = (await rpc("dashboard_summary", { p_from: range.from, p_to: range.to })) as unknown as DashboardSummary;
      return {
        sales: Number(s.sales_total),
        salesCount: Number(s.sales_count),
        grossProfit: s.gross_profit == null ? null : Number(s.gross_profit),
        expenses: s.expenses_total == null ? null : Number(s.expenses_total),
        netProfit: s.net_profit == null ? null : Number(s.net_profit),
        cash: Number(s.cash_received),
        owedToMe: Number(s.owed_to_me),
      };
    },

    async debts() {
      const rows = check(
        await db
          .from("debts")
          .select("id, party_name, party_phone, party_id, original_amount, amount_paid, due_date, incurred_at")
          .eq("business_id", business)
          .eq("direction", "receivable")
          .neq("status", "settled")
          .is("voided_at", null)
          .order("incurred_at")
          .limit(300),
      );
      const people = check(await db.from("customers").select("id, name, phone").eq("business_id", business).limit(1000)) ?? [];
      const phone = new Map(people.flatMap((p) => [[p.id, p.phone], [String(p.name).toLowerCase(), p.phone]]));
      const now = Date.now();
      return (rows ?? []).map((d) => ({
        id: d.id,
        name: d.party_name,
        phone: d.party_phone ?? phone.get(d.party_id) ?? phone.get(String(d.party_name).toLowerCase()) ?? null,
        balance: Number(d.original_amount) - Number(d.amount_paid),
        due: d.due_date,
        overdue: Boolean(d.due_date) && new Date(d.due_date).getTime() < now,
      }));
    },

    async stock() {
      const rows = check(
        await db
          .from("products")
          .select("id, name, stock_qty, low_stock_threshold, selling_price, track_stock")
          .eq("business_id", business)
          .eq("is_active", true)
          .order("name")
          .limit(1000),
      );
      return (rows ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        qty: Number(p.stock_qty),
        threshold: Number(p.low_stock_threshold),
        price: Number(p.selling_price),
        tracked: p.track_stock,
      }));
    },

    async categories() {
      const rows = check(
        await db.from("categories").select("name").eq("business_id", business).eq("kind", "expense").eq("archived", false).order("sort_order"),
      );
      return (rows ?? []).map((c) => String(c.name));
    },

    async payroll(): Promise<PayrollView> {
      const period = currentPeriod();
      const [staff, run] = await Promise.all([
        db.from("employees").select("id, salary").eq("business_id", business).eq("is_active", true),
        db.from("payroll_runs").select("id, status").eq("business_id", business).eq("period", period).maybeSingle(),
      ]);
      const people = check(staff) ?? [];
      const current = check(run);
      if (!current) {
        return { period, runId: null, status: "none", staffCount: people.length, total: people.reduce((a, p) => a + Number(p.salary), 0), people: [] };
      }
      const items = check(
        await db.from("payroll_items").select("id, name, base, bonus, deduction, net").eq("run_id", current.id).order("name"),
      ) ?? [];
      return {
        period,
        runId: current.id,
        status: current.status,
        staffCount: current.status === "paid" ? items.length : people.length,
        total: items.reduce((a, i) => a + Number(i.net), 0),
        people: items.map((i) => ({ itemId: i.id, name: i.name, base: Number(i.base), bonus: Number(i.bonus), deduction: Number(i.deduction), net: Number(i.net) })),
      };
    },

    async repeatingDue() {
      const rows = check(
        await db
          .from("expenses")
          .select("id, description, category_name, amount, next_due_at")
          .eq("business_id", business)
          .eq("status", "recorded")
          .neq("recurrence", "none")
          .lte("next_due_at", new Date().toISOString())
          .order("next_due_at")
          .limit(50),
      );
      return (rows ?? []).map((e) => ({ id: e.id, description: e.description ?? e.category_name ?? "Expense", amount: Number(e.amount), due: e.next_due_at }));
    },

    async execute(tool, a) {
      if ((MORE_TOOLS as readonly string[]).includes(tool)) return runForm(tool as MoreTool, a);
      switch (tool as BookTool) {
        case "record_expense": {
          let categoryId: string | null = null;
          if (a.category) {
            const row = check(
              await db.from("categories").select("id").eq("business_id", business).eq("kind", "expense").eq("name", a.category as string).maybeSingle(),
            );
            categoryId = row?.id ?? null;
          }
          await rpc("record_expense", { p_amount: a.amount, p_category_id: categoryId, p_description: a.description, p_recurrence: a.repeats, ...(a.date ? { p_spent_at: a.date } : {}) });
          return `${money(Number(a.amount))} recorded for ${a.description}.`;
        }
        case "record_sale": {
          const paid = Number(a.paid);
          const method = a.method as { name: string; kind: string } | null;
          const s = await rpc("record_sale", {
            p_items: (a.items as Args[]).map((i) => ({ ...i, unit_discount: 0 })),
            p_customer_name: a.customer,
            p_payments: paid > 0 ? [{ amount: paid, method_name: method?.name ?? "Cash", method_kind: method?.kind ?? "cash" }] : [],
          });
          return `Sale ${s.invoice_no} saved: ${money(Number(s.total))}.`;
        }
        case "record_debt_payment": {
          const d = await rpc("pay_debt", { p_debt_id: a.debt_id, p_amount: a.amount });
          return `Payment saved. ${a.name} now owes ${money(Number(d.balance))} on that balance.`;
        }
        case "add_staff":
          check(await db.from("employees").insert({ business_id: business, name: a.name as string, job_title: a.job_title as string | null, salary: a.salary as number }));
          return `${a.name} is on your staff list.`;
        case "prepare_payroll": {
          const p = await rpc("prepare_payroll", { p_period: a.period });
          return `${periodName(String(a.period))} payroll is ready: ${money(Number(p.total))}. Add any bonuses or deductions, then pay from your bank.`;
        }
        case "adjust_pay": {
          const p = await rpc("update_payroll_item", { p_item_id: a.item_id, p_bonus: a.bonus, p_deduction: a.deduction, p_note: a.note });
          return `${a.name}'s take-home is now ${money(Number(p.net))}.`;
        }
        case "mark_payroll_paid": {
          const p = await rpc("mark_payroll_paid", { p_run_id: a.run_id });
          return `Payroll marked as paid and ${money(Number(p.total))} added to your expenses.`;
        }
        case "post_repeating_expenses": {
          const ids = a.ids as string[];
          for (const id of ids) await rpc("post_recurring_expense", { p_expense_id: id });
          return `${ids.length} repeating ${ids.length === 1 ? "expense" : "expenses"} recorded.`;
        }
        case "create_reminder":
          check(await db.from("reminders").insert({ business_id: business, title: a.title as string, due_at: a.due_at as string }));
          return "Reminder set. It will show on your dashboard.";
        default:
          throw new Error("I don't know how to do that one.");
      }
    },
  };
}
