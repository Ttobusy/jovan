import { formatMoney, formatRelative, formatShortDate, whatsappLink } from "@/lib/format";
import { amountOf as amount, BotQuestion, num, one, str, type Draft } from "./propose-kit";
import { proposeMore } from "./propose-more";
import { MORE_TOOLS, type Args, type BookTool, type BotBackend, type DebtView, type MoreTool, type WriteTool } from "./types";

export { BotQuestion, matchByName, type Draft } from "./propose-kit";

export function periodName(period: string): string {
  return new Date(`${period.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString("en-NG", { month: "long", year: "numeric" });
}

/**
 * Turn a request into an exact, checkable slip: names resolved to records,
 * amounts parsed, totals worked out. What the person approves is what runs.
 */
export async function propose(b: BotBackend, tool: WriteTool, raw: Args): Promise<Draft> {
  return (MORE_TOOLS as readonly string[]).includes(tool) ? proposeMore(b, tool as MoreTool, raw) : proposeBook(b, tool as BookTool, raw);
}

async function proposeBook(b: BotBackend, tool: BookTool, raw: Args): Promise<Draft> {
  const money = (n: number) => formatMoney(n, { currency: b.currency, compactDecimals: true });
  const needMoney = () => {
    if (!b.canSeeMoney) throw new BotQuestion("Only a manager or the owner can do that.");
  };
  const needOwner = () => {
    if (!b.canSeePayroll) throw new BotQuestion("Payroll is private to the owner.");
  };

  switch (tool) {
    case "record_expense": {
      needMoney();
      const value = amount(raw.amount, "it");
      const description = str(raw.description) || "Expense";
      const categories = await b.categories();
      const wanted = str(raw.category).toLowerCase();
      const category = categories.find((c) => c.toLowerCase() === wanted) ?? guessCategory(description, categories);
      const repeat = ["weekly", "monthly", "yearly"].includes(str(raw.repeats)) ? str(raw.repeats) : "none";
      const when = raw.date ? new Date(String(raw.date)) : null;
      if (when && (Number.isNaN(when.getTime()) || when.getTime() > new Date().getTime() + 86_400_000)) throw new BotQuestion("Which day did you spend it?");
      return {
        tool,
        args: { amount: value, description, category, repeats: repeat, date: when?.toISOString() ?? null },
        title: "Record an expense",
        details: [
          { label: "For", value: description },
          { label: "Amount", value: money(value) },
          { label: "Category", value: category ?? "Uncategorised" },
          ...(when ? [{ label: "Date", value: formatShortDate(when) }] : []),
          ...(repeat !== "none" ? [{ label: "Repeats", value: repeat }] : []),
        ],
      };
    }

    case "record_sale": {
      const lines = Array.isArray(raw.items) ? (raw.items as Args[]) : [];
      if (!lines.length) throw new BotQuestion("What did you sell, and how many?");
      const stock = await b.stock();
      const items = lines.slice(0, 50).map((line) => {
        const qty = num(line.qty ?? 1);
        if (!(qty > 0)) throw new BotQuestion(`How many ${str(line.name)} did you sell?`);
        const product = one(stock, str(line.name), "a product");
        if (product.tracked && product.qty < qty)
          throw new BotQuestion(`You only have ${product.qty} ${product.name} in stock, so I can't record ${qty}.`);
        // Only managers may change a price. For everyone else the price list wins.
        const price = b.canSeeMoney && line.unit_price != null ? num(line.unit_price) : product.price;
        if (!(price >= 0)) throw new BotQuestion(`What price did you sell ${product.name} for?`);
        return { product_id: product.id, name: product.name, qty, unit_price: price };
      });
      const total = Math.round(items.reduce((a, i) => a + i.qty * i.unit_price, 0) * 100) / 100;
      const paid = raw.paid == null ? total : Math.min(Math.max(num(raw.paid) || 0, 0), total);
      const customer = str(raw.customer, 160) || null;
      const wantedMethod = str(raw.method);
      const methods = (await b.find("payment_method")).filter((m) => m.enabled && m.kind !== "credit");
      const method = wantedMethod
        ? methods.find((m) => m.name.toLowerCase() === wantedMethod.toLowerCase()) ?? methods.find((m) => `${m.name} ${m.kind}`.toLowerCase().includes(wantedMethod.toLowerCase()))
        : methods.find((m) => m.kind === "cash") ?? methods[0];
      if (!method && paid > 0) throw new BotQuestion(`Which payment method? ${methods.map((m) => m.name).join(", ")}.`);
      if (paid < total && !customer) throw new BotQuestion("Who is buying on credit? I need a name to track the balance.");
      return {
        tool,
        args: { items, paid, customer, method: method ? { name: method.name, kind: method.kind } : null },
        title: "Record a sale",
        details: [
          ...items.map((i) => ({ label: `${i.qty} × ${i.name}`, value: money(i.qty * i.unit_price) })),
          ...(customer ? [{ label: "Customer", value: customer }] : []),
          { label: "Total", value: money(total) },
          ...(paid > 0 && method ? [{ label: "Paid by", value: method.name }] : []),
          ...(paid < total ? [{ label: "Paid now", value: money(paid) }, { label: "Still owed", value: money(total - paid) }] : []),
        ],
      };
    }

    case "record_debt_payment": {
      const value = amount(raw.amount, "the payment");
      const debt = one(await oldestPerPerson(b), str(raw.name), "a customer who owes you");
      if (value > debt.balance)
        throw new BotQuestion(`${debt.name}'s balance is ${money(debt.balance)}, which is less than ${money(value)}. What amount should I record?`);
      return {
        tool,
        args: { debt_id: debt.id, amount: value, name: debt.name },
        title: `Record a payment from ${debt.name}`,
        details: [
          { label: "Received", value: money(value) },
          { label: "Balance after", value: money(debt.balance - value) },
        ],
      };
    }

    case "add_staff": {
      needOwner();
      const name = str(raw.name, 120);
      if (!name) throw new BotQuestion("What is their name?");
      const salary = amount(raw.salary, `${name}'s monthly pay`);
      const job = str(raw.job_title, 80) || null;
      return {
        tool,
        args: { name, job_title: job, salary },
        title: `Add ${name} to your staff`,
        details: [...(job ? [{ label: "Role", value: job }] : []), { label: "Monthly pay", value: money(salary) }],
      };
    }

    case "prepare_payroll": {
      needOwner();
      const p = await b.payroll();
      if (p.status === "paid") throw new BotQuestion(`${periodName(p.period)} payroll is already marked as paid.`);
      if (p.staffCount === 0) throw new BotQuestion("You have no staff on file yet. Tell me, for example, “add Ada as cashier at 80,000”.");
      if (p.status === "draft" && p.people.length >= p.staffCount)
        throw new BotQuestion(
          `${periodName(p.period)} payroll is ready: ${money(p.total)} for ${p.people.length} ${p.people.length === 1 ? "person" : "people"}. When you have sent the money, say “mark payroll as paid”.`,
        );
      return {
        tool,
        args: { period: p.period },
        title: `Prepare ${periodName(p.period)} payroll`,
        details: [
          { label: "People", value: String(p.staffCount) },
          { label: "Before changes", value: money(p.total) },
        ],
      };
    }

    case "adjust_pay": {
      needOwner();
      const p = await b.payroll();
      if (p.status !== "draft") throw new BotQuestion("Prepare this month's payroll first, then I can change someone's pay.");
      const person = one(p.people, str(raw.name), "anyone on this payroll");
      const bonus = raw.bonus == null ? person.bonus : Math.max(num(raw.bonus) || 0, 0);
      const deduction = raw.deduction == null ? person.deduction : Math.max(num(raw.deduction) || 0, 0);
      const net = person.base + bonus - deduction;
      if (net < 0) throw new BotQuestion(`That would take ${person.name}'s pay below zero.`);
      return {
        tool,
        args: { item_id: person.itemId, bonus, deduction, note: str(raw.note) || null, name: person.name },
        title: `Change ${person.name}'s pay for ${periodName(p.period)}`,
        details: [
          { label: "Base", value: money(person.base) },
          { label: "Bonus", value: money(bonus) },
          { label: "Deductions", value: money(deduction) },
          { label: "Take-home", value: money(net) },
        ],
      };
    }

    case "mark_payroll_paid": {
      needOwner();
      const p = await b.payroll();
      if (p.status === "paid") throw new BotQuestion(`${periodName(p.period)} payroll is already marked as paid.`);
      if (p.status === "none" || !p.runId) throw new BotQuestion("This month's payroll isn't prepared yet. Say “prepare payroll” first.");
      return {
        tool,
        args: { run_id: p.runId, period: p.period },
        title: `Mark ${periodName(p.period)} payroll as paid`,
        details: [
          ...p.people.slice(0, 8).map((x) => ({ label: x.name, value: money(x.net) })),
          ...(p.people.length > 8 ? [{ label: "Others", value: `${p.people.length - 8} more` }] : []),
          { label: "Total", value: money(p.total) },
        ],
      };
    }

    case "post_repeating_expenses": {
      needMoney();
      const due = await b.repeatingDue();
      if (!due.length) throw new BotQuestion("No repeating expenses are due right now.");
      return {
        tool,
        args: { ids: due.map((d) => d.id) },
        title: due.length === 1 ? "Record a repeating expense" : `Record ${due.length} repeating expenses`,
        details: [
          ...due.map((d) => ({ label: `${d.description}, due ${formatShortDate(d.due)}`, value: money(d.amount) })),
          { label: "Total", value: money(due.reduce((a, d) => a + d.amount, 0)) },
        ],
      };
    }

    case "create_reminder": {
      const title = str(raw.title);
      if (!title) throw new BotQuestion("What should I remind you about?");
      const due = new Date(String(raw.due_at ?? ""));
      if (Number.isNaN(due.getTime())) throw new BotQuestion("When should I remind you?");
      return {
        tool,
        args: { title, due_at: due.toISOString() },
        title: "Set a reminder",
        details: [
          { label: "About", value: title },
          { label: "When", value: `${formatShortDate(due)} (${formatRelative(due)})` },
        ],
      };
    }
  }
}

/** One row per customer: the balance a payment or reminder should go against first. */
async function oldestPerPerson(b: BotBackend): Promise<DebtView[]> {
  const seen = new Map<string, DebtView>();
  for (const d of await b.debts()) if (!seen.has(d.name.toLowerCase())) seen.set(d.name.toLowerCase(), d);
  return [...seen.values()];
}

const HINTS: Array<[RegExp, RegExp]> = [
  [/fuel|petrol|diesel|gas\b|generator/i, /fuel|generator|transport|utilit/i],
  [/transport|bus|taxi|uber|bolt|delivery|dispatch/i, /transport|delivery|logistic/i],
  [/rent|lease/i, /rent/i],
  [/light|electric|nepa|water|power/i, /electric|utilit|power/i],
  [/internet|data|airtime|phone|wifi/i, /internet|data|airtime|phone|communicat|utilit/i],
  [/salary|wage|payroll/i, /salar|wage|payroll/i],
  [/repair|fix|maintenance/i, /repair|mainten/i],
  [/advert|flyer|promo|marketing/i, /market|advert/i],
  [/bank|pos charge|transfer fee|charges?/i, /bank|charge|fee/i],
];

export function guessCategory(text: string, categories: string[]): string | null {
  const low = text.toLowerCase();
  const direct = categories.find((c) => low.includes(c.toLowerCase()));
  if (direct) return direct;
  for (const [words, target] of HINTS) {
    if (words.test(text)) {
      const hit = categories.find((c) => target.test(c));
      if (hit) return hit;
    }
  }
  return categories.find((c) => /^(other|misc)/i.test(c)) ?? null;
}

/** WhatsApp reminders are drafted here and sent by the person, from their own phone. */
export async function draftReminders(b: BotBackend, name?: string) {
  const all = await b.debts();
  const people = new Map<string, { name: string; phone: string | null; total: number; overdue: boolean }>();
  for (const d of all) {
    const key = d.name.toLowerCase();
    const row = people.get(key) ?? { name: d.name, phone: null, total: 0, overdue: false };
    row.total += d.balance;
    row.phone ??= d.phone;
    row.overdue ||= d.overdue;
    people.set(key, row);
  }
  let rows = [...people.values()];
  if (name) rows = [one(rows, name, "a customer who owes you")];
  else if (rows.some((r) => r.overdue)) rows = rows.filter((r) => r.overdue);
  return rows.slice(0, 8).map((r) => ({
    ...r,
    href: whatsappLink(
      r.phone,
      `Hello ${r.name}, this is a friendly reminder from ${b.businessName}. Your balance is ${formatMoney(r.total, { currency: b.currency, compactDecimals: true })}. Please let us know when to expect it. Thank you.`,
    ),
  }));
}
