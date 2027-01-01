import { formatMoney } from "@/lib/format";
import { dayOfMonth } from "@/lib/period";
import { periodName } from "./propose";
import type { BotBackend } from "./types";

export interface BriefItem {
  id: string;
  title: string;
  detail: string;
  /** What to say to the bot to deal with it. */
  ask: string;
  action: string;
}

/** What needs attention today, worked out from the records. Most urgent first. */
export async function buildBrief(b: BotBackend, now = new Date()): Promise<BriefItem[]> {
  const money = (n: number) => formatMoney(n, { currency: b.currency, compactDecimals: true });
  const [debts, stock, repeating, payroll] = await Promise.all([
    b.debts(),
    b.stock(),
    b.canSeeMoney ? b.repeatingDue() : [],
    b.canSeePayroll ? b.payroll() : null,
  ]);
  const items: BriefItem[] = [];

  if (payroll && payroll.staffCount > 0 && payroll.status !== "paid" && (payroll.status === "draft" || dayOfMonth(now) >= 24)) {
    const draft = payroll.status === "draft";
    items.push({
      id: "payroll",
      title: `${periodName(payroll.period)} payroll ${draft ? "is waiting to be paid" : "hasn't been started"}`,
      detail: `${money(payroll.total)} for ${payroll.staffCount} ${payroll.staffCount === 1 ? "person" : "people"}`,
      ask: draft ? "mark payroll as paid" : "prepare payroll",
      action: draft ? "I've sent it" : "Prepare it",
    });
  }
  if (repeating.length) {
    items.push({
      id: "repeating",
      title: `${repeating.length} repeating ${repeating.length === 1 ? "expense is" : "expenses are"} due`,
      detail: `${repeating.slice(0, 2).map((r) => r.description).join(", ")}. ${money(repeating.reduce((a, r) => a + r.amount, 0))} in all`,
      ask: "record my repeating expenses",
      action: "Record",
    });
  }
  const late = debts.filter((d) => d.overdue);
  if (late.length) {
    items.push({
      id: "debts",
      title: `${money(late.reduce((a, d) => a + d.balance, 0))} is overdue from customers`,
      detail: [...new Set(late.map((d) => d.name))].slice(0, 3).join(", "),
      ask: "chase overdue customers",
      action: "Draft reminders",
    });
  }
  const low = stock.filter((s) => s.tracked && s.qty <= s.threshold);
  if (low.length) {
    items.push({
      id: "stock",
      title: `${low.length} ${low.length === 1 ? "product is" : "products are"} running low`,
      detail: low.slice(0, 3).map((s) => `${s.name}, ${s.qty} left`).join("; "),
      ask: "what is low in stock?",
      action: "See the list",
    });
  }
  return items;
}
