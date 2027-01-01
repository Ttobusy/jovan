import { formatMoney } from "@/lib/format";
import { dateOnly, startOfMonth } from "@/lib/period";
import { periodName } from "@/lib/bot/propose";
import { rangeOf } from "@/lib/bot/range";
import { BotQuestion } from "@/lib/bot/propose-kit";
import type { Args, BotBackend, FindKind, PayrollView, Row } from "@/lib/bot/types";

/**
 * The live demo's books: an invented shop kept in the visitor's browser.
 * It follows the same rules as the real app, and forgets everything on reload.
 */

interface Product { id: string; name: string; qty: number; threshold: number; price: number; cost: number; off?: boolean }
export interface DemoSale { no: string; at: string; customer: string | null; items: Array<{ name: string; qty: number; price: number; cost: number }>; total: number; paid: number; voided?: boolean }
export interface DemoDebt { id: string; name: string; phone: string | null; balance: number; due: string; sale?: string }
interface Expense { at: string; description: string; category: string; amount: number }
interface Staff { id: string; name: string; job: string; salary: number }

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY - 60_000).toISOString();

export class DemoShop implements BotBackend {
  currency = "NGN";
  businessName = "Sample Provisions";
  canSeeMoney = true;
  canSeePayroll = true;
  version = 0;
  private listeners = new Set<() => void>();

  products: Product[] = [
    { id: "p1", name: "Rice 5kg", qty: 18, threshold: 6, price: 9500, cost: 8100 },
    { id: "p2", name: "Peak Milk 900g", qty: 4, threshold: 6, price: 6200, cost: 5300 },
    { id: "p3", name: "Indomie carton", qty: 21, threshold: 8, price: 9800, cost: 8700 },
    { id: "p4", name: "Groundnut oil 3L", qty: 3, threshold: 5, price: 11500, cost: 9900 },
    { id: "p5", name: "Sugar 1kg", qty: 40, threshold: 10, price: 2100, cost: 1700 },
    { id: "p6", name: "Milo 500g", qty: 15, threshold: 5, price: 4800, cost: 4000 },
  ];
  sales: DemoSale[] = [];
  debts: () => Promise<Array<DemoDebt & { overdue: boolean }>> = async () =>
    this.owed.filter((d) => d.balance > 0).map((d) => ({ ...d, overdue: new Date(d.due).getTime() < Date.now() }));
  owed: DemoDebt[] = [
    { id: "d1", name: "Mama Tolu", phone: null, balance: 24500, due: ago(6) },
    { id: "d2", name: "Chidi Stores", phone: null, balance: 38000, due: ago(-5) },
  ];
  owing: DemoDebt[] = [{ id: "o1", name: "Alhaji Musa Wholesale", phone: null, balance: 60000, due: ago(-9) }];
  expenses: Expense[] = [
    { at: ago(1), description: "Generator fuel", category: "Fuel", amount: 18500 },
    { at: ago(4), description: "Delivery van", category: "Transport", amount: 12000 },
    { at: ago(8), description: "Electricity", category: "Utilities", amount: 15000 },
    { at: ago(12), description: "Shop cleaning", category: "Other", amount: 6000 },
  ];
  staff: Staff[] = [
    { id: "s1", name: "Ada Obi", job: "Cashier", salary: 80000 },
    { id: "s2", name: "Bayo Ade", job: "Store keeper", salary: 65000 },
  ];
  repeating = [{ id: "r1", description: "Internet", amount: 12000, due: ago(0) }];
  reminders: Array<{ title: string; at: string }> = [];
  run: { status: "draft" | "paid"; items: PayrollView["people"] } | null = null;

  constructor() {
    // A fixed pattern, so every visitor sees the same believable fortnight.
    for (let d = 13; d >= 0; d--) {
      for (let n = 0; n < 2 + ((d * 5) % 3); n++) {
        const a = this.products[(d * 3 + n * 2) % 6];
        const b = this.products[(d + n + 1) % 6];
        const lines = a === b ? [a] : [a, b];
        const items = lines.map((p, i) => ({ name: p.name, qty: 1 + ((d + n + i) % 3), price: p.price, cost: p.cost }));
        const total = items.reduce((t, i) => t + i.qty * i.price, 0);
        this.sales.push({ no: `INV-${1001 + this.sales.length}`, at: new Date(new Date(ago(d)).getTime() - n * 60_000).toISOString(), customer: null, items, total, paid: total });
      }
    }
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  snapshot = () => this.version;
  private changed() {
    this.version++;
    this.listeners.forEach((fn) => fn());
  }

  numbers(from: string, to: string) {
    const within = (at: string) => at >= from && at < to;
    const sales = this.sales.filter((s) => !s.voided && within(s.at));
    const total = sales.reduce((a, s) => a + s.total, 0);
    const cost = sales.reduce((a, s) => a + s.items.reduce((c, i) => c + i.qty * i.cost, 0), 0);
    const expenses = this.expenses.filter((e) => within(e.at)).reduce((a, e) => a + e.amount, 0);
    return {
      sales: total,
      salesCount: sales.length,
      grossProfit: total - cost,
      expenses,
      netProfit: total - cost - expenses,
      cash: sales.reduce((a, s) => a + s.paid, 0) + this.repaid.filter((r) => within(r.at)).reduce((a, r) => a + r.amount, 0),
      owedToMe: this.owed.reduce((a, d) => a + d.balance, 0),
    };
  }
  private repaid: Array<{ at: string; amount: number }> = [];

  days() {
    return Array.from({ length: 14 }, (_, i) => {
      const date = dateOnly(new Date(Date.now() - (13 - i) * DAY));
      return {
        date,
        sales: this.sales.filter((s) => !s.voided && dateOnly(s.at) === date).reduce((a, s) => a + s.total, 0),
        costs: this.expenses.filter((e) => dateOnly(e.at) === date).reduce((a, e) => a + e.amount, 0),
      };
    });
  }

  async summary(period: Parameters<BotBackend["summary"]>[0]) {
    const r = rangeOf(period);
    return this.numbers(r.from, r.to);
  }
  async stock() {
    return this.products.filter((p) => !p.off).map((p) => ({ ...p, tracked: true }));
  }
  async categories() {
    return ["Rent", "Fuel", "Transport", "Utilities", "Salaries", "Other"];
  }
  async repeatingDue() {
    return this.repeating;
  }
  async payroll(): Promise<PayrollView> {
    const period = dateOnly(new Date(startOfMonth().getTime() + DAY / 2));
    const people = this.run?.items ?? [];
    const total = this.run ? people.reduce((a, p) => a + p.net, 0) : this.staff.reduce((a, s) => a + s.salary, 0);
    return { period, runId: this.run ? "run" : null, status: this.run?.status ?? "none", staffCount: this.staff.length, total, people };
  }

  allows = (_: unknown) => true;
  async bestSellers() {
    const from = rangeOf("month").from;
    const sum = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const i of this.sales.filter((s) => !s.voided && s.at >= from).flatMap((s) => s.items)) {
      const row = sum.get(i.name) ?? { name: i.name, qty: 0, revenue: 0 };
      row.qty += i.qty;
      row.revenue += i.qty * i.price;
      sum.set(i.name, row);
    }
    return [...sum.values()].sort((x, y) => y.revenue - x.revenue).slice(0, 5);
  }
  async find(kind: FindKind): Promise<Row[]> {
    switch (kind) {
      case "products":
        return this.products.map((p) => ({ ...p, type: "product", selling_price: p.price, stock_qty: p.qty, low_stock_threshold: p.threshold, track_stock: true, is_active: !p.off, sku: null }));
      case "sales":
        return this.sales.filter((s) => !s.voided).reverse().map((s) => ({ id: s.no, name: s.no, customer: s.customer, total: s.total, at: s.at }));
      case "expenses":
        return this.expenses.map((e) => ({ id: `${e.at}|${e.description}`, name: e.description, category: e.category, amount: e.amount, at: e.at }));
      case "receivables":
        return this.owed.filter((d) => d.balance > 0).map((d) => ({ ...d }));
      case "payables":
        return this.owing.filter((d) => d.balance > 0).map((d) => ({ ...d }));
      case "staff":
        return this.staff.map((s) => ({ ...s, job_title: s.job, phone: null }));
      case "payment_method":
        return [["Cash", "cash"], ["Transfer", "transfer"], ["POS", "pos"]].map(([name, k]) => ({ id: k, name, kind: k, enabled: true }));
      default:
        throw new BotQuestion("The demo keeps to the shop's books. In your own account I can change the team and settings too.");
    }
  }

  async execute(tool: Parameters<BotBackend["execute"]>[0], a: Args): Promise<string> {
    const money = (n: number) => formatMoney(n, { currency: this.currency, compactDecimals: true });
    const now = new Date().toISOString();
    const spend = (amount: number, description: string, category: string) => this.expenses.unshift({ at: now, amount, description, category });
    let result = "";
    switch (tool) {
      case "record_expense":
        spend(Number(a.amount), String(a.description), String(a.category ?? "Other"));
        result = `${money(Number(a.amount))} recorded for ${a.description}.`;
        break;
      case "record_sale": {
        const lines = a.items as Array<{ product_id: string; name: string; qty: number; unit_price: number }>;
        for (const l of lines) if (this.products.find((p) => p.id === l.product_id)!.qty < l.qty) throw new Error(`Not enough ${l.name} in stock.`);
        const items = lines.map((l) => {
          const p = this.products.find((x) => x.id === l.product_id)!;
          p.qty -= l.qty;
          return { name: l.name, qty: l.qty, price: l.unit_price, cost: p.cost };
        });
        const total = items.reduce((t, i) => t + i.qty * i.price, 0);
        const paid = Number(a.paid);
        const no = `INV-${1001 + this.sales.length}`;
        this.sales.push({ no, at: now, customer: (a.customer as string) ?? null, items, total, paid });
        if (paid < total) this.owed.push({ id: `d${this.owed.length + 1}`, name: String(a.customer), phone: null, balance: total - paid, due: ago(-14), sale: no });
        result = `Sale ${no} saved: ${money(total)}.`;
        break;
      }
      case "record_debt_payment": {
        const d = this.owed.find((x) => x.id === a.debt_id)!;
        if (Number(a.amount) > d.balance) throw new Error("That is more than the balance.");
        d.balance -= Number(a.amount);
        this.repaid.push({ at: now, amount: Number(a.amount) });
        result = `Payment saved. ${d.name} now owes ${money(d.balance)} on that balance.`;
        break;
      }
      case "add_staff":
        this.staff.push({ id: `s${this.staff.length + 1}`, name: String(a.name), job: String(a.job_title ?? ""), salary: Number(a.salary) });
        result = `${a.name} is on your staff list.`;
        break;
      case "prepare_payroll": {
        const old = this.run?.items ?? [];
        this.run = { status: "draft", items: this.staff.map((s) => old.find((i) => i.itemId === s.id) ?? { itemId: s.id, name: s.name, base: s.salary, bonus: 0, deduction: 0, net: s.salary }) };
        result = `${periodName(String(a.period))} payroll is ready. Add any bonuses or deductions, then pay from your bank.`;
        break;
      }
      case "adjust_pay": {
        const i = this.run!.items.find((x) => x.itemId === a.item_id)!;
        Object.assign(i, { bonus: Number(a.bonus), deduction: Number(a.deduction), net: i.base + Number(a.bonus) - Number(a.deduction) });
        result = `${i.name}'s take-home is now ${money(i.net)}.`;
        break;
      }
      case "mark_payroll_paid": {
        if (this.run!.status === "paid") throw new Error("Already paid.");
        const total = this.run!.items.reduce((t, i) => t + i.net, 0);
        this.run!.status = "paid";
        spend(total, "Payroll", "Salaries");
        result = `Payroll marked as paid and ${money(total)} added to your expenses.`;
        break;
      }
      case "post_repeating_expenses":
        for (const r of this.repeating) spend(r.amount, r.description, "Utilities");
        result = `${this.repeating.length} repeating ${this.repeating.length === 1 ? "expense" : "expenses"} recorded.`;
        this.repeating = [];
        break;
      case "add_product":
        this.products.push({ id: `p${this.products.length + 1}`, name: String(a.name), qty: Number(a.stock_qty), threshold: Number(a.low_stock_threshold), price: Number(a.selling_price), cost: Number(a.cost_price || 0) });
        result = `${a.name} added to your products.`;
        break;
      case "edit_product": {
        const p = this.products.find((x) => x.id === a.product_id)!;
        Object.assign(p, { name: a.name, price: Number(a.selling_price), threshold: Number(a.low_stock_threshold), ...(a.cost_price !== "" ? { cost: Number(a.cost_price) } : {}) });
        result = "Product saved.";
        break;
      }
      case "restock": {
        const p = this.products.find((x) => x.id === a.product_id)!;
        const qty = Number(a.qty);
        const total = qty * Number(a.unit_cost);
        // Average cost, as in the real app, so profit stays right after a price change.
        p.cost = Math.round(((p.qty * p.cost + total) / (p.qty + qty)) * 100) / 100;
        p.qty += qty;
        const left = total - Number(a.paid_amount);
        if (left > 0) this.owing.push({ id: `o${this.owing.length + 1}`, name: String(a.supplier_name), phone: null, balance: left, due: ago(-14) });
        result = `Stock updated. ${p.qty} ${p.name} now in stock.`;
        break;
      }
      case "adjust_stock": {
        const p = this.products.find((x) => x.id === a.product_id)!;
        p.qty += Number(a.delta);
        result = `Stock adjusted to ${p.qty}.`;
        break;
      }
      case "archive_product": {
        const p = this.products.find((x) => x.id === a.product_id)!;
        p.off = a.active !== true;
        result = p.off ? `${p.name} is off sale. Its history is kept.` : `${p.name} is back on sale.`;
        break;
      }
      case "void_sale": {
        const s = this.sales.find((x) => x.no === a.sale_id && !x.voided);
        if (!s) throw new Error("That sale was already voided.");
        s.voided = true;
        for (const i of s.items) {
          const p = this.products.find((x) => x.name === i.name);
          if (p) p.qty += i.qty;
        }
        this.owed = this.owed.filter((d) => d.sale !== s.no);
        result = `${s.no} voided. The stock is back and it no longer counts.`;
        break;
      }
      case "void_expense":
        this.expenses = this.expenses.filter((e) => `${e.at}|${e.description}` !== a.expense_id);
        result = "Expense voided. It no longer counts in your reports.";
        break;
      case "add_debt": {
        const list = a.direction === "payable" ? this.owing : this.owed;
        list.push({ id: `${a.direction}${list.length + 1}`, name: String(a.party_name), phone: null, balance: Number(a.amount), due: a.due_date ? String(a.due_date) : ago(-14) });
        result = a.direction === "payable" ? `Added: you owe ${a.party_name} ${money(Number(a.amount))}.` : `Added: ${a.party_name} owes ${money(Number(a.amount))}.`;
        break;
      }
      case "pay_supplier": {
        const d = this.owing.find((x) => x.id === a.debt_id)!;
        d.balance -= Number(a.amount);
        result = `Payment recorded. You now owe ${d.name} ${money(d.balance)}.`;
        break;
      }
      case "edit_debt": {
        const d = [...this.owed, ...this.owing].find((x) => x.id === a.debt_id)!;
        if (a.due_date) d.due = String(a.due_date);
        if (a.party_phone) d.phone = String(a.party_phone);
        result = "Saved.";
        break;
      }
      case "edit_staff": {
        const s = this.staff.find((x) => x.id === a.id)!;
        Object.assign(s, { name: a.name, salary: Number(a.salary), job: a.job_title });
        result = "Saved.";
        break;
      }
      case "remove_staff":
        this.staff = this.staff.filter((x) => x.id !== a.id);
        result = `${a.label} is off the payroll.`;
        break;
      case "create_reminder":
        this.reminders.push({ title: String(a.title), at: String(a.due_at) });
        result = "Reminder set.";
        break;
      default:
        throw new Error("That one works in your own account, not in the demo.");
    }
    this.changed();
    return result;
  }
}
