import { formatMoney, formatQty, formatShortDate } from "@/lib/format";
import type { Capability } from "@/lib/permissions";
import { amountOf as amount, BotQuestion, needText, num, one, str, type Draft } from "./propose-kit";
import type { Args, BotBackend, Detail, MoreTool, Row } from "./types";

/**
 * The rest of the dashboard: products, corrections, supplier balances, staff
 * records, team and settings. Each slip holds the same fields the screen's own
 * form would send, and approving it runs that same form action.
 */

const NEEDS: Record<MoreTool, [Capability, string]> = {
  add_product: ["inventory.edit", "add products"],
  edit_product: ["inventory.edit", "change products"],
  restock: ["inventory.edit", "restock"],
  adjust_stock: ["inventory.adjust", "correct stock"],
  archive_product: ["inventory.edit", "remove products"],
  void_sale: ["sales.void", "void sales"],
  void_expense: ["expenses.void", "void expenses"],
  add_debt: ["debts.create", "add debts"],
  pay_supplier: ["expenses.view", "record supplier payments"],
  edit_debt: ["debts.create", "change debts"],
  edit_staff: ["payroll.manage", "change staff records"],
  remove_staff: ["payroll.manage", "remove staff"],
  manage_list: ["settings.edit", "change settings"],
  edit_business: ["settings.edit", "change settings"],
  toggle_feature: ["settings.modules", "change settings"],
  add_member: ["team.manage", "manage the team"],
  change_member_role: ["team.manage", "manage the team"],
  remove_member: ["team.manage", "manage the team"],
};

export const LISTS = {
  expense_category: "Expense category",
  product_category: "Product category",
  unit: "Unit",
  payment_method: "Payment method",
} as const;

export const SECTIONS = ["sales", "expenses", "inventory", "debts", "reports"] as const;
export const CARDS: Record<string, string> = {
  sales: "Sales", grossProfit: "Gross profit", netProfit: "Net profit", cashReceived: "Cash received",
  expenses: "Expenses", owedToMe: "Money owed to me", iOwe: "Money I owe", lowStock: "Low stock",
};

const ROLE = { manager: "Manager", sales: "Sales staff" } as const;
const roleOf = (v: unknown): keyof typeof ROLE => {
  const t = str(v).toLowerCase();
  if (/manager/.test(t)) return "manager";
  if (/sale|staff|cashier/.test(t)) return "sales";
  throw new BotQuestion("Should they be a manager or sales staff?");
};
const day = (v: unknown) => {
  if (!str(v)) return null;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) throw new BotQuestion("Which date?");
  return new Date(d.getTime() + 3_600_000).toISOString().slice(0, 10);
};

export async function proposeMore(b: BotBackend, tool: MoreTool, raw: Args): Promise<Draft> {
  const [capability, what] = NEEDS[tool];
  if (!b.allows(capability)) throw new BotQuestion(`Your role can't ${what}. Ask the owner.`);
  const money = (n: unknown) => formatMoney(Number(n), { currency: b.currency, compactDecimals: true });
  const draft = (title: string, args: Args, details: Detail[]): Draft => ({ tool, args, title, details });
  const product = async (rows?: Row[]) => one(rows ?? (await b.find("products")).filter((p) => p.is_active), str(raw.name), "a product");
  const change = (label: string, from: unknown, to: unknown): Detail => ({ label, value: `${from || "none"} → ${to || "none"}` });

  switch (tool) {
    case "add_product": {
      const name = needText(raw.name, "What is the product called?");
      if ((await b.find("products")).some((p) => p.name.toLowerCase() === name.toLowerCase()))
        throw new BotQuestion(`${name} is already in your products. Do you want to restock it or change its price?`);
      const price = amount(raw.price, `${name}'s selling price`);
      const service = raw.type === "service";
      const cost = raw.cost == null ? null : num(raw.cost);
      const qty = service ? 0 : Math.max(num(raw.qty ?? 0) || 0, 0);
      const low = Math.max(num(raw.low_stock ?? 0) || 0, 0);
      return draft(`Add ${name}`, {
        name, type: service ? "service" : "product", selling_price: price, cost_price: cost ?? "", sku: str(raw.sku, 60),
        track_stock: !service, stock_qty: qty, low_stock_threshold: low, label: name,
      }, [
        { label: "Selling price", value: money(price) },
        { label: "Costs you", value: cost == null ? "not given" : money(cost) },
        ...(service ? [{ label: "Type", value: "Service, no stock" }] : [{ label: "In stock now", value: formatQty(qty) }, { label: "Warn me at", value: formatQty(low) }]),
      ]);
    }

    case "edit_product": {
      const p = await product();
      const next = {
        name: str(raw.new_name, 160) || p.name,
        selling_price: raw.price == null ? p.selling_price : amount(raw.price, "the new price"),
        low_stock_threshold: raw.low_stock == null ? p.low_stock_threshold : Math.max(num(raw.low_stock) || 0, 0),
        sku: raw.sku == null ? p.sku : str(raw.sku, 60),
      };
      const cost = raw.cost == null ? "" : amount(raw.cost, "the new cost");
      const details = [
        ...(next.name !== p.name ? [change("Name", p.name, next.name)] : []),
        ...(next.selling_price !== p.selling_price ? [change("Price", money(p.selling_price), money(next.selling_price))] : []),
        ...(cost !== "" ? [{ label: "Costs you", value: money(cost) }] : []),
        ...(next.low_stock_threshold !== p.low_stock_threshold ? [change("Warn me at", String(p.low_stock_threshold), String(next.low_stock_threshold))] : []),
        ...(next.sku !== p.sku ? [change("Code", p.sku, next.sku)] : []),
      ];
      if (!details.length) throw new BotQuestion(`What should I change about ${p.name}? I can change its name, price, cost, code or low-stock level.`);
      return draft(`Change ${p.name}`, {
        product_id: p.id, ...next, cost_price: cost, type: p.type, category_id: p.category_id, unit_id: p.unit_id, track_stock: p.track_stock,
      }, details);
    }

    case "restock": {
      const p = await product();
      if (!p.track_stock) throw new BotQuestion(`${p.name} doesn't keep a stock count.`);
      const qty = amount(raw.qty, "added, in units");
      const cost = raw.unit_cost == null ? null : amount(raw.unit_cost, "the cost of each one");
      const supplier = str(raw.supplier, 120);
      const total = cost == null ? null : Math.round(cost * qty * 100) / 100;
      const paid = raw.paid == null ? total : Math.max(num(raw.paid) || 0, 0);
      if (cost == null) throw new BotQuestion(`What did each ${p.name} cost you? I need it to work out your profit.`);
      if (paid! > total!) throw new BotQuestion(`That stock comes to ${money(total)}. How much of it did you pay?`);
      if (paid! < total! && !supplier) throw new BotQuestion("Which supplier do you owe the rest to?");
      return draft(`Restock ${p.name}`, { product_id: p.id, qty, unit_cost: cost, paid_amount: paid, supplier_name: supplier }, [
        { label: "Adding", value: formatQty(qty) },
        { label: "Stock after", value: formatQty(Number(p.stock_qty) + qty) },
        { label: "Each cost", value: money(cost) },
        { label: "Total", value: money(total) },
        ...(supplier ? [{ label: "Supplier", value: supplier }] : []),
        ...(paid! < total! ? [{ label: "You still owe", value: money(total! - paid!) }] : []),
      ]);
    }

    case "adjust_stock": {
      const p = await product();
      if (!p.track_stock) throw new BotQuestion(`${p.name} doesn't keep a stock count.`);
      const now = Number(p.stock_qty);
      const delta = raw.new_qty != null ? num(raw.new_qty) - now : num(raw.change);
      if (!Number.isFinite(delta) || delta === 0) throw new BotQuestion(`${p.name} shows ${formatQty(now)} in stock. What should the count be?`);
      if (now + delta < 0) throw new BotQuestion(`You only have ${formatQty(now)} ${p.name}, so I can't take off ${formatQty(-delta)}.`);
      const reason = str(raw.reason) || "Stock count corrected";
      return draft(`Correct the count of ${p.name}`, { product_id: p.id, delta, reason }, [
        change("In stock", formatQty(now), formatQty(now + delta) || "0"),
        { label: "Reason", value: reason },
      ]);
    }

    case "archive_product": {
      const back = raw.active === true;
      const p = await product((await b.find("products")).filter((x) => Boolean(x.is_active) !== back));
      return draft(back ? `Bring back ${p.name}` : `Remove ${p.name} from sale`, { product_id: p.id, active: back }, [
        { label: "Past sales", value: "kept" },
        ...(back ? [] : [{ label: "Can be undone", value: "yes" }]),
      ]);
    }

    case "void_sale": {
      const rows = await b.find("sales");
      if (!rows.length) throw new BotQuestion("There are no sales to void.");
      const wanted = str(raw.invoice_no).toLowerCase();
      const hits = !wanted || wanted === "last" ? rows.slice(0, 1) : rows.filter((r) => r.name.toLowerCase().endsWith(wanted));
      if (hits.length !== 1) throw new BotQuestion(`I need the receipt number. The latest are ${rows.slice(0, 3).map((r) => `${r.name} (${money(r.total)})`).join(", ")}.`);
      const s = hits[0];
      const reason = str(raw.reason) || "Recorded by mistake";
      return draft(`Void sale ${s.name}`, { sale_id: s.id, reason, label: s.name }, [
        { label: "Customer", value: str(s.customer) || "Walk-in" },
        { label: "Amount", value: money(s.total) },
        { label: "Date", value: formatShortDate(String(s.at)) },
        { label: "Stock", value: "goes back" },
        { label: "Cash and balance", value: "cancelled" },
        { label: "Reason", value: reason },
      ]);
    }

    case "void_expense": {
      const rows = await b.find("expenses");
      const q = str(raw.description).toLowerCase();
      const value = raw.amount == null ? null : num(raw.amount);
      const hits = q === "last" ? rows.slice(0, 1) : rows.filter((r) => (!q || `${r.name} ${r.category ?? ""}`.toLowerCase().includes(q)) && (value == null || Number(r.amount) === value));
      if (!hits.length) throw new BotQuestion("I can't find that expense in your recent records.");
      if (hits.length > 1) throw new BotQuestion(`Which one? ${hits.slice(0, 4).map((r) => `${r.name} ${money(r.amount)} on ${formatShortDate(String(r.at))}`).join("; ")}. Tell me the amount.`);
      const e = hits[0];
      const reason = str(raw.reason) || "Recorded by mistake";
      return draft(`Void ${e.name}`, { expense_id: e.id, reason }, [
        { label: "Amount", value: money(e.amount) },
        { label: "Date", value: formatShortDate(String(e.at)) },
        { label: "Reason", value: reason },
      ]);
    }

    case "add_debt": {
      const mine = raw.direction === "payable";
      const name = needText(raw.name, mine ? "Who do you owe?" : "Who owes you?");
      const value = amount(raw.amount, "owed");
      const due = day(raw.due);
      return draft(mine ? `You owe ${name}` : `${name} owes you`, {
        direction: mine ? "payable" : "receivable", party_name: name, amount: value, due_date: due ?? "", party_phone: str(raw.phone, 40),
      }, [
        { label: "Amount", value: money(value) },
        { label: "Due", value: due ? formatShortDate(due) : "no date" },
        ...(str(raw.phone) ? [{ label: "Phone", value: str(raw.phone, 40) }] : []),
      ]);
    }

    case "pay_supplier": {
      const d = one(firstPerName(await b.find("payables")), str(raw.name), "anyone you owe");
      const value = amount(raw.amount, "the payment");
      if (value > Number(d.balance)) throw new BotQuestion(`You owe ${d.name} ${money(d.balance)}, which is less than ${money(value)}. What amount should I record?`);
      return draft(`Record a payment to ${d.name}`, { debt_id: d.id, amount: value }, [
        { label: "You paid", value: money(value) },
        { label: "Still owed", value: money(Number(d.balance) - value) },
      ]);
    }

    case "edit_debt": {
      const all = [...(await b.find("receivables")), ...(await b.find("payables"))];
      const d = one(firstPerName(all), str(raw.name), "a debt");
      const due = day(raw.due);
      const phone = str(raw.phone, 40);
      if (!due && !phone) throw new BotQuestion(`What should I change for ${d.name}: the due date or the phone number?`);
      return draft(`Change ${d.name}'s debt`, { debt_id: d.id, ...(due ? { due_date: due } : {}), ...(phone ? { party_phone: phone } : {}) }, [
        ...(due ? [change("Due", d.due ? formatShortDate(String(d.due)) : "", formatShortDate(due))] : []),
        ...(phone ? [change("Phone", d.phone, phone)] : []),
      ]);
    }

    case "edit_staff": {
      const s = one(await b.find("staff"), str(raw.name), "a staff member");
      const next = {
        name: str(raw.new_name, 120) || s.name,
        salary: raw.salary == null ? s.salary : amount(raw.salary, "the new pay"),
        job_title: raw.job_title == null ? s.job_title : str(raw.job_title, 80),
        phone: raw.phone == null ? s.phone : str(raw.phone, 40),
      };
      const details = [
        ...(next.name !== s.name ? [change("Name", s.name, next.name)] : []),
        ...(next.salary !== s.salary ? [change("Monthly pay", money(s.salary), money(next.salary))] : []),
        ...(next.job_title !== s.job_title ? [change("Role", s.job_title, next.job_title)] : []),
        ...(next.phone !== s.phone ? [change("Phone", s.phone, next.phone)] : []),
      ];
      if (!details.length) throw new BotQuestion(`What should I change for ${s.name}: pay, role, phone or name?`);
      return draft(`Change ${s.name}'s record`, { id: s.id, ...next }, details);
    }

    case "remove_staff": {
      const s = one(await b.find("staff"), str(raw.name), "a staff member");
      return draft(`Take ${s.name} off payroll`, { id: s.id, label: s.name }, [
        { label: "Monthly pay", value: money(s.salary) },
        { label: "Past payslips", value: "kept" },
      ]);
    }

    case "manage_list": {
      const list = str(raw.list) as keyof typeof LISTS;
      const label = LISTS[list];
      if (!label) throw new BotQuestion("Is that an expense category, a product category, a unit or a payment method?");
      const aLabel = `${list === "expense_category" ? "an" : "a"} ${label.toLowerCase()}`;
      const action = str(raw.action) || "add";
      const name = needText(raw.name, `What is the ${label.toLowerCase()} called?`);
      if (action === "add") {
        const kind = list === "payment_method" ? methodKind(name) : list === "product_category" ? "product" : "expense";
        return draft(`Add ${aLabel}`, { list, action, name, kind }, [{ label, value: name }]);
      }
      const row = one(await b.find(list), name, aLabel);
      if (action === "rename") {
        const to = needText(raw.new_name, `What should ${row.name} be called?`);
        return draft(`Rename ${aLabel}`, { list, action, id: row.id, name: to }, [change(label, row.name, to)]);
      }
      if (list === "unit") throw new BotQuestion("Units can be added or renamed, but not turned off.");
      const on = action === "turn_on";
      return draft(`Turn ${on ? "on" : "off"} ${row.name}`, { list, action, id: row.id, archived: !on, enabled: on, kind: row.kind }, [
        { label, value: row.name },
        { label: "Past records", value: "unchanged" },
      ]);
    }

    case "edit_business": {
      const [now] = await b.find("business");
      const next: Args = { ...now };
      delete next.id;
      const details: Detail[] = [];
      const set = (key: string, label: string, value: unknown) => {
        if (value == null || value === now[key]) return;
        details.push(change(label, now[key], value));
        next[key] = value;
      };
      set("name", "Name", raw.name == null ? null : str(raw.name, 120));
      if (raw.tax_rate != null) {
        const rate = num(raw.tax_rate);
        if (!(rate >= 0 && rate <= 100)) throw new BotQuestion("The tax rate should be between 0 and 100.");
        if (rate !== Number(now.tax_rate)) details.push(change("Tax on receipts", `${now.tax_rate}%`, `${rate}%`));
        next.tax_rate = rate;
      }
      set("receipt_footer", "Receipt message", raw.receipt_footer == null ? null : str(raw.receipt_footer, 300));
      set("brand_color", "Colour", raw.brand_color == null ? null : str(raw.brand_color, 7).toUpperCase());
      if (!details.length) throw new BotQuestion("What should I change: the business name, tax rate, receipt message or colour?");
      return draft("Change business details", next, details);
    }

    case "toggle_feature": {
      const card = raw.area === "card";
      const wanted = str(raw.name).toLowerCase().replace(/\s*(card|page|section|menu)$/, "");
      const options: Array<[string, string]> = card ? Object.entries(CARDS) : SECTIONS.map((s) => [s, s[0].toUpperCase() + s.slice(1)]);
      const hit = options.find(([k, l]) => k.toLowerCase() === wanted || l.toLowerCase() === wanted);
      if (!hit) throw new BotQuestion(`Which one? ${options.map(([, l]) => l).join(", ")}.`);
      const [now] = await b.find("features");
      const on = raw.on !== false;
      const key = card ? "cards" : "sections";
      const set = new Set(now[key] as string[]);
      if (set.has(hit[0]) === on) throw new BotQuestion(`${hit[1]} is already ${on ? "showing" : "hidden"}.`);
      if (on) set.add(hit[0]);
      else set.delete(hit[0]);
      return draft(`${on ? "Show" : "Hide"} ${hit[1]}`, { area: card ? "card" : "section", keys: options.map(([k]) => k).filter((k) => set.has(k)) }, [
        { label: card ? "Dashboard card" : "Menu section", value: hit[1] },
        { label: "Records", value: "kept" },
      ]);
    }

    case "add_member": {
      const email = str(raw.email).toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new BotQuestion("What email did they sign up to BizLedger with?");
      const role = roleOf(raw.role ?? "sales");
      return draft("Add someone to your team", { email, role }, [
        { label: "Email", value: email },
        { label: "Role", value: ROLE[role] },
        { label: "Sees profit", value: role === "manager" ? "yes" : "no" },
      ]);
    }

    case "change_member_role": {
      const m = one(await b.find("team"), str(raw.name), "someone on your team");
      const role = roleOf(raw.role);
      if (m.role === role) throw new BotQuestion(`${m.name} is already ${ROLE[role].toLowerCase()}.`);
      return draft(`Change ${m.name}'s access`, { user_id: m.id, role }, [
        change("Role", m.role === "sales" ? "Sales staff" : m.role === "manager" ? "Manager" : "Owner", ROLE[role]),
        { label: "Sees profit", value: role === "manager" ? "yes" : "no" },
      ]);
    }

    case "remove_member": {
      const m = one(await b.find("team"), str(raw.name), "someone on your team");
      return draft(`Remove ${m.name} from your team`, { user_id: m.id }, [
        { label: "Email", value: str(m.email) },
        { label: "Their access", value: "ends now" },
        { label: "Their records", value: "stay" },
      ]);
    }
  }
}

function methodKind(name: string): string {
  if (/pos|terminal/i.test(name)) return "pos";
  if (/card/i.test(name)) return "card";
  if (/cash/i.test(name)) return "cash";
  return /transfer|bank|opay|palmpay|kuda|moniepoint|ussd/i.test(name) ? "transfer" : "other";
}

/** The oldest balance for each person, which is the one to pay first. */
function firstPerName(rows: Row[]): Row[] {
  const seen = new Map<string, Row>();
  for (const r of rows) if (!seen.has(r.name.toLowerCase())) seen.set(r.name.toLowerCase(), r);
  return [...seen.values()];
}
