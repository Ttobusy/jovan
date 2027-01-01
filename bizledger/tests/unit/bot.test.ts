import { describe, expect, it } from "vitest";
import { parseAmount, parseIntent, parseWhen, runCommands, splitTasks } from "@/lib/bot/commands";
import { renameFrom } from "@/lib/bot/phrases";
import { DemoShop } from "@/lib/demo/store";

const write = (t: string) => {
  const i = parseIntent(t);
  return i?.kind === "write" ? { tool: i.tool, ...i.args } : i;
};

describe("the rest of the dashboard", () => {
  it.each([
    ["add product Bournvita at 4,500, costs 3,800, 20 in stock, warn at 5", { tool: "add_product", name: "Bournvita", type: "product", price: 4500, cost: 3800, qty: 20, low_stock: 5 }],
    ["add service Home delivery at 1,500", { tool: "add_product", name: "Home delivery", type: "service", price: 1500 }],
    ["change the price of milo to 5k", { tool: "edit_product", name: "milo", price: 5000 }],
    ["rename Milo 500g to Milo tin", { tool: "edit_product", name: "Milo 500g", new_name: "Milo tin" }],
    ["restock 20 sugar at 1,700 each from Musa, paid 10k", { tool: "restock", qty: 20, name: "sugar", unit_cost: 1700, supplier: "Musa", paid: 10000 }],
    ["2 milo damaged", { tool: "adjust_stock", name: "milo", change: -2, reason: "Damaged" }],
    ["set the stock of sugar to 38", { tool: "adjust_stock", name: "sugar", new_qty: 38 }],
    ["stop selling sugar", { tool: "archive_product", name: "sugar", active: false }],
    ["void the last sale", { tool: "void_sale", invoice_no: "last" }],
    ["cancel sale INV-1004 because wrong customer", { tool: "void_sale", invoice_no: "INV-1004", reason: "wrong customer" }],
    ["cancel the electricity expense", { tool: "void_expense", description: "electricity" }],
    ["I owe Musa 40k", { tool: "add_debt", direction: "payable", name: "Musa", amount: 40000 }],
    ["Bola owes me 7,500", { tool: "add_debt", direction: "receivable", name: "Bola", amount: 7500 }],
    ["paid supplier Musa 10k", { tool: "pay_supplier", name: "Musa", amount: 10000 }],
    ["change Ada's salary to 90,000", { tool: "edit_staff", name: "Ada", salary: 90000 }],
    ["remove Bayo from payroll", { tool: "remove_staff", name: "Bayo" }],
    ["add expense category Packaging", { tool: "manage_list", list: "expense_category", action: "add", name: "Packaging" }],
    ["turn off payment method POS", { tool: "manage_list", list: "payment_method", action: "turn_off", name: "POS" }],
    ["change my business name to Tolu Stores", { tool: "edit_business", name: "Tolu Stores" }],
    ["set tax to 7.5%", { tool: "edit_business", tax_rate: 7.5 }],
    ["hide the inventory page", { tool: "toggle_feature", area: "section", name: "inventory", on: false }],
    ["add ngozi@example.com as manager", { tool: "add_member", email: "ngozi@example.com", role: "manager" }],
    ["make Ngozi sales staff", { tool: "change_member_role", name: "Ngozi", role: "sales staff" }],
    ["remove Ngozi from the team", { tool: "remove_member", name: "Ngozi" }],
  ])("%s", (t, want) => expect(write(t)).toMatchObject(want));

  it.each([["who do I owe?", "list"], ["best sellers", "best"], ["import my bank statement", "open"], ["open payroll", "open"]])("%s", (t, kind) =>
    expect(parseIntent(t)?.kind).toBe(kind));

  it.each([["call yourself Zuri", "Zuri"], ["Change your name to Mr. Ledger please", "Mr. Ledger"], ["what is your name", null], ["rename Milo to Milo tin", null]])("name: %s", (t, n) =>
    expect(renameFrom(t)).toBe(n));

  const shop = () => {
    const s = new DemoShop();
    const say = async (t: string) => {
      const r = await runCommands(s, t);
      for (const d of r.drafts) await s.execute(d.tool, d.args);
      return r;
    };
    return { s, say, qty: (n: string) => s.products.find((p) => p.name === n)!.qty };
  };

  it("restocks on part credit: stock, average cost and the supplier's balance all move", async () => {
    const { s, say, qty } = shop();
    await say("restock 20 sugar at 2,300 each from Musa Ltd, paid 30k");
    expect(qty("Sugar 1kg")).toBe(60);
    expect(s.products[4].cost).toBe(1900);
    expect(s.owing.at(-1)).toMatchObject({ name: "Musa Ltd", balance: 16000 });
  });

  it("voids a credit sale once and puts everything back", async () => {
    const { s, say, qty } = shop();
    const from = new Date(0).toISOString(), to = new Date(Date.now() + 1e6).toISOString();
    const before = s.numbers(from, to);
    await say("sold 2 milo to Bola, paid 0");
    expect(qty("Milo 500g")).toBe(13);
    const { drafts } = await runCommands(s, "void the last sale");
    await s.execute(drafts[0].tool, drafts[0].args);
    expect(qty("Milo 500g")).toBe(15);
    expect(s.numbers(from, to)).toEqual(before);
    await expect(s.execute(drafts[0].tool, drafts[0].args)).rejects.toThrow("already voided");
  });

  it("asks instead of guessing", async () => {
    const { say } = shop();
    expect((await say("restock 5 sugar")).text).toContain("cost you");
    expect((await say("restock 5 sugar at 1,000 each, paid 2k")).text).toContain("supplier");
    expect((await say("99 milo damaged")).text).toContain("only have 15");
    expect((await say("paid supplier Musa 90k")).text).toContain("less than");
  });

  it("refuses jobs the person's role does not allow", async () => {
    const { s } = shop();
    s.allows = () => false;
    for (const t of ["change the price of milo to 1", "void the last sale", "remove Bayo from payroll", "set tax to 1%"]) {
      const r = await runCommands(s, t);
      expect(r.drafts).toHaveLength(0);
      expect(r.text).toContain("Your role can't");
    }
  });
});

describe("bot commands", () => {
  it.each([["₦18,500", 18500], ["5k", 5000], ["1.2m", 1200000], ["250 naira", 250], ["none", null]])("amount %s", (t, n) =>
    expect(parseAmount(t)).toBe(n));

  it.each([
    ["spent 5,000 on fuel", { tool: "record_expense", amount: 5000, description: "Fuel" }],
    ["Paid 12k for internet every month", { tool: "record_expense", amount: 12000, description: "Internet", repeats: "monthly" }],
    ["record fuel 18,500", { tool: "record_expense", amount: 18500, description: "Fuel" }],
    ["I paid 3000 for transport", { tool: "record_expense", amount: 3000, description: "Transport" }],
    ["Mama Tolu paid 15,000", { tool: "record_debt_payment", name: "Mama Tolu", amount: 15000 }],
    ["Chidi has paid me back 2k", { tool: "record_debt_payment", name: "Chidi", amount: 2000 }],
    ["add Ada Obi as cashier at 80,000", { tool: "add_staff", name: "Ada Obi", job_title: "Cashier", salary: 80000 }],
    ["add staff Bayo on 60k", { tool: "add_staff", name: "Bayo", salary: 60000 }],
    ["prepare payroll", { tool: "prepare_payroll" }],
    ["run this month's payroll", { tool: "prepare_payroll" }],
    ["mark payroll as paid", { tool: "mark_payroll_paid" }],
    ["give Ada a bonus of 10,000", { tool: "adjust_pay", name: "Ada", bonus: 10000 }],
    ["give Ada a 10,000 bonus this month", { tool: "adjust_pay", name: "Ada", bonus: 10000 }],
    ["Generator fuel 18,500", { tool: "record_expense", amount: 18500, description: "Generator fuel" }],
    ["deduct 5k from Bayo's pay", { tool: "adjust_pay", name: "Bayo", deduction: 5000 }],
    ["record my repeating bills", { tool: "post_repeating_expenses" }],
  ])("%s", (t, want) => expect(write(t)).toMatchObject(want));

  it("reads a sale with two items, a customer and part payment", () =>
    expect(write("sold 2 peak milk and 3 indomie to Mama Tolu, paid 5k")).toMatchObject({
      tool: "record_sale", customer: "Mama Tolu", paid: 5000,
      items: [{ qty: 2, name: "peak milk" }, { qty: 3, name: "indomie" }],
    }));

  it("reads how a sale was paid, and a spend from yesterday", () => {
    expect(write("sold 3 milo to Bola, paid 5k by transfer")).toMatchObject({ customer: "Bola", paid: 5000, method: "transfer", items: [{ qty: 3, name: "milo" }] });
    expect(write("sold 1 rice, paid by POS")).toMatchObject({ paid: null, method: "POS", items: [{ qty: 1, name: "rice" }] });
    const spend = write("spent 5k on fuel yesterday") as unknown as { description: string; date: string };
    expect(spend.description).toBe("Fuel");
    expect(Date.now() - Date.parse(spend.date)).toBeGreaterThan(86_000_000);
  });

  it.each([
    ["who owes me?", "debts"], ["what is low in stock", "stock"], ["is payroll done", "payroll"], ["hello", "hello"],
    ["how much profit did I make this month", "summary"], ["how much did I spend yesterday", "summary"], ["remind Chidi", "chase"],
  ])("%s", (t, kind) => expect(parseIntent(t)?.kind).toBe(kind));

  it.each([
    ["how much money did i make this month", "month", "profit"], ["how much money did i make thismonth", "month", "profit"],
    ["How much have I made this month?", "month", "profit"], ["hw much did i make dis month", "month", "profit"],
    ["my income last month", "last_month", "profit"], ["what is my proft this mnth", "month", "profit"],
    ["how much did I make this year", "year", "profit"], ["how much did i spend last year", "last_year", "expenses"],
    ["how is my business doing this week", "week", "all"], ["total slaes yesterday", "yesterday", "sales"], ["thismonth", "month", "all"],
  ])("answers “%s”", async (t, period, focus) => {
    const s = new DemoShop();
    const asked: string[] = [];
    const real = s.summary.bind(s);
    s.summary = (p) => { asked.push(p); return real(p); };
    const { text } = await runCommands(s, t);
    expect(asked).toEqual([period]);
    expect(text).toMatch({ profit: /You (made|lost)|Nothing is recorded/, expenses: /Running costs/, sales: /You sold .* across/, all: /After the cost of goods/ }[focus]!);
  });

  it("carries a question on to another date", async () => {
    const s = new DemoShop();
    expect((await runCommands(s, "thismonth", ["who owes me?", "how much money did I make"])).text).toMatch(/^You (made|lost) .* this month/);
    expect((await runCommands(s, "and last month?", ["what did I spend this month", "thank you"])).text).toMatch(/^Running costs last month/);
  });

  it("never turns a question into a record, or a half sentence into an answer", async () => {
    const s = new DemoShop();
    for (const t of ["the weather is nice", "Mama Tolu 5,000", "how much money did i make from 5000 naira bread"]) expect((await runCommands(s, t)).drafts).toHaveLength(0);
    expect((await runCommands(s, "the weather is nice")).text).toMatch(/didn't get that/);
  });

  it("does not guess", () => ["the weather is nice", "Mama Tolu 5,000"].forEach((t) => expect(parseIntent(t)).toBeNull()));

  it("splits separate tasks but not the items of a sale", () => {
    expect(splitTasks("spent 5k on fuel and remind me to pay rent on friday")).toHaveLength(2);
    expect(splitTasks("Generator fuel 18,500. And give Ada a 10,000 bonus this month.")).toHaveLength(2);
    expect(splitTasks("sold 2 milk and 3 indomie")).toHaveLength(1);
  });

  it("finds the next real date", () => {
    const now = new Date(2027, 1, 10, 12);
    expect(parseWhen("pay rent on the 30th", now).at.getMonth()).toBe(2);
    const fri = parseWhen("pay rent on friday", now);
    expect([fri.at.getDay(), fri.rest]).toEqual([5, "pay rent"]);
  });
});
