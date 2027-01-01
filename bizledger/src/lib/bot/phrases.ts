import type { Args, FindKind, MoreTool } from "./types";

/** Plain phrases for the rest of the dashboard, so these jobs work without AI too. */
export type MoreIntent =
  | { kind: "write"; tool: MoreTool; args: Args }
  | { kind: "list"; what: FindKind }
  | { kind: "best" }
  | { kind: "open"; page: string };

const N = String.raw`(?:₦|n|ngn)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|m|thousand|million)?\b(?:\s*naira)?`;
const value = (n: string | undefined, unit?: string) => {
  if (!n) return null;
  const u = unit?.toLowerCase();
  return Number(n.replace(/,/g, "")) * (u === "k" || u === "thousand" ? 1e3 : u === "m" || u === "million" ? 1e6 : 1);
};
const tidy = (s: string) => s.replace(/^[\s,"“]+|[\s,."”]+$/g, "").trim();

export const PAGES: Record<string, { label: string; href: string; words: RegExp }> = {
  store: { label: "JOVAN store", href: "/store", words: /jovan|storefront|online store|promo|discount codes?|payouts?|reviews/ },
  import: { label: "Bring in a file", href: "/connect", words: /import|upload|excel|csv|spreadsheet|statement/ },
  keys: { label: "Connect your website", href: "/connect", words: /api|key|website|connect|till/ },
  export: { label: "Reports and downloads", href: "/reports", words: /export|download|pdf|print|reports?/ },
  logo: { label: "Logo and receipt", href: "/settings?tab=branding", words: /logo/ },
  billing: { label: "Plan and billing", href: "/settings?tab=billing", words: /billing|subscription|my plan/ },
  profile: { label: "Your account", href: "/settings?tab=profile", words: /password|my account|my profile/ },
  settings: { label: "Settings", href: "/settings", words: /settings/ },
  new_sale: { label: "New sale", href: "/sales/new", words: /new sale|sale screen/ },
  dashboard: { label: "Dashboard", href: "/dashboard", words: /dashboard|home/ },
  sales: { label: "Sales", href: "/sales", words: /sales/ },
  expenses: { label: "Expenses", href: "/expenses", words: /expenses/ },
  inventory: { label: "Inventory", href: "/inventory", words: /inventory|products|stock/ },
  debts: { label: "Debts", href: "/debts", words: /debts?/ },
  payroll: { label: "Payroll", href: "/payroll", words: /payroll/ },
};

/** "Call yourself Zuri" renames the bot straight away. Returns the new name. */
export function renameFrom(text: string): string | null {
  const m = /^(?:please )?(?:change your name to|rename yourself(?: to| as)?|call yourself|your (?:new )?name is(?: now)?|(?:i want to|i will|i'll|let me) (?:call|name) you) (.+)$/i.exec(text.trim());
  const name = m ? tidy(m[1].replace(/ (?:now|from now on|please)[.!]*$/i, "")).replace(/[!?]+$/, "") : "";
  return name && name.length <= 24 ? name : null;
}

const LIST_WORD: Array<[RegExp, string]> = [
  [/^expense categor(?:y|ies)$/i, "expense_category"], [/^product categor(?:y|ies)$/i, "product_category"],
  [/^unit$/i, "unit"], [/^payment method$/i, "payment_method"],
];
const LIST = String.raw`(expense category|product category|unit|payment method)`;
const listOf = (s: string) => LIST_WORD.find(([re]) => re.test(s))![1];

export function parseMore(text: string): MoreIntent | null {
  const t = text.toLowerCase();
  const re = (s: string) => new RegExp(s, "iu").exec(text);
  const write = (tool: MoreTool, args: Args): MoreIntent => ({ kind: "write", tool, args });
  let m: RegExpExecArray | null;

  if (/^(?:show|list|see|view)?\s*(?:me )?(?:my |the )?(?:best|top)[ -]?sell(?:ers|ing)/.test(t) || /what sells? (?:best|most)/.test(t)) return { kind: "best" };
  if (/who do (?:i|we) owe|what do (?:i|we) owe|^(?:money )?(?:i|we) owe$|suppliers? (?:i|we) owe/.test(t)) return { kind: "list", what: "payables" };
  if ((m = /^(?:show|list|see|view)(?: me)?(?: my| the| all| recent)* (team|staff|expenses|sales|products)$/.exec(t)) || (m = /^who is on my (team|staff)/.exec(t)))
    return { kind: "list", what: m[1] as FindKind };

  // Lists, business details and what is shown
  if ((m = re(`^(?:add|create)(?: an?| the| new)* ${LIST}:? (?:called |named )?(.+)$`))) return write("manage_list", { list: listOf(m[1]), action: "add", name: tidy(m[2]) });
  if ((m = re(`^rename(?: the)? ${LIST} (.+?) (?:to|as) (.+)$`))) return write("manage_list", { list: listOf(m[1]), action: "rename", name: tidy(m[2]), new_name: tidy(m[3]) });
  if ((m = re(`^(?:turn (off|on)|(remove|disable|enable|restore))(?: the)? ${LIST} (.+)$`)))
    return write("manage_list", { list: listOf(m[3]), action: /^(on|enable|restore)$/i.test(m[1] ?? m[2]) ? "turn_on" : "turn_off", name: tidy(m[4]) });
  if ((m = re(String.raw`^(?:change|set|rename)(?: my| the)? (?:business|company|shop|store)(?: name)? to (.+)$`))) return write("edit_business", { name: tidy(m[1]) });
  if ((m = re(String.raw`^(?:change|set)(?: my| the)? (?:tax|vat)(?: rate)?(?: to| at)? (\d+(?:\.\d+)?)\s*(?:%|percent)?$`))) return write("edit_business", { tax_rate: Number(m[1]) });
  if ((m = re(String.raw`^(?:change|set)(?: my| the)? receipt (?:message|footer|note) to (.+)$`))) return write("edit_business", { receipt_footer: tidy(m[1]) });
  if ((m = re(String.raw`^(show|hide)(?: the)? (.+?) (card|section|page|menu)$`))) return write("toggle_feature", { area: /card/i.test(m[3]) ? "card" : "section", name: tidy(m[2]), on: /show/i.test(m[1]) });

  // Team
  if ((m = re(String.raw`^(?:add|invite) (\S+@\S+\.\S+?)(?: to (?:my |the )?team)?(?:,? as (?:an? )?(.+))?$`))) return write("add_member", { email: tidy(m[1]), role: m[2] ? tidy(m[2]) : "sales" });
  if ((m = re(String.raw`^make (.+?) (?:an? )?(manager|sales staff|salesperson|cashier)$`))) return write("change_member_role", { name: tidy(m[1]), role: m[2] });
  if ((m = re(String.raw`^remove (.+?) from (?:my |the )?team$`))) return write("remove_member", { name: tidy(m[1]) });

  // Staff records
  if ((m = re(`^(?:change|set|raise|increase|reduce|update) (.+?)(?:'s|’s)? (?:salary|pay|wage) to ${N}$`))) return write("edit_staff", { name: tidy(m[1]), salary: value(m[2], m[3]) });
  if ((m = re(String.raw`^(?:remove|sack|fire|take off)(?: staff| employee)? (.+?) (?:from|off) (?:the )?(?:payroll|staff)$`)) || (m = re(String.raw`^remove (?:staff|employee) (.+)$`)))
    return write("remove_staff", { name: tidy(m[1]) });

  // Corrections
  if ((m = re(String.raw`^(?:void|cancel|reverse|undo|delete)(?: the| my)* last (sale|expense)(?:,? (?:because|reason:?|as) (.+))?$`)))
    return m[1].toLowerCase() === "sale" ? write("void_sale", { invoice_no: "last", reason: m[2] }) : write("void_expense", { description: "last", reason: m[2] });
  if ((m = re(String.raw`^(?:void|cancel|reverse|undo|delete)(?: the)? (?:sale|receipt|invoice) (\S+?)(?:,? (?:because|reason:?|as) (.+))?$`))) return write("void_sale", { invoice_no: tidy(m[1]), reason: m[2] });
  if ((m = re(`^(?:void|cancel|reverse|undo|delete)(?: the)? (.+?) expense(?: of ${N})?(?:,? (?:because|reason:?|as) (.+))?$`))) return write("void_expense", { description: tidy(m[1]), amount: value(m[2], m[3]), reason: m[4] });

  // Products and stock
  if ((m = re(`^(?:add|create)(?: an?| new| the)* (product|service|item):? (.+?),? (?:at|for|price|selling at|sells for) ${N}(.*)$`))) {
    const rest = m[5];
    const cost = new RegExp(`(?:costs?(?: me| price)?|bought (?:at|for))(?: of)? ${N}`, "i").exec(rest);
    const qty = /(\d[\d,]*) (?:in stock|units?|pieces|pcs|available)|(?:stock|qty|quantity)(?: of)? (\d[\d,]*)/i.exec(rest);
    const low = /(?:warn(?: me)?|alert(?: me)?|low)(?: at)? (\d+)/i.exec(rest);
    return write("add_product", {
      name: tidy(m[2]), type: /service/i.test(m[1]) ? "service" : "product", price: value(m[3], m[4]), cost: cost ? value(cost[1], cost[2]) : null,
      qty: qty ? value(qty[1] ?? qty[2]) : null, low_stock: low ? Number(low[1]) : null,
    });
  }
  if ((m = re(`^(?:restock|add stock:?|stock up(?: on)?|received|bought stock:?) (\\d[\\d,]*)\\s*(?:x|×|pcs|units? of|more)?\\s*(.+?)(?:,? (?:at|for|@) ${N}(?: each)?)?(?:,? from (.+?))?(?:,? (?:and )?paid ${N})?$`)))
    return write("restock", { qty: value(m[1]), name: tidy(m[2]), unit_cost: value(m[3], m[4]), supplier: m[5] ? tidy(m[5]) : null, paid: m[6] ? value(m[6], m[7]) : null });
  if ((m = re(`^(?:change|set|update)(?: the)? price of (.+?) to ${N}$`)) || (m = re(`^(?:change|set|update) (.+?)(?:'s|’s)? price to ${N}$`))) return write("edit_product", { name: tidy(m[1]), price: value(m[2], m[3]) });
  if ((m = re(String.raw`^rename (?:product )?(.+?) to (.+)$`))) return write("edit_product", { name: tidy(m[1]), new_name: tidy(m[2]) });
  if ((m = re(String.raw`^(?:change|set|correct|update)(?: the)? (?:stock|count|quantity)(?: count)? of (.+?) to (\d[\d,]*(?:\.\d+)?)(?:,? (?:because|reason:?|as) (.+))?$`))) return write("adjust_stock", { name: tidy(m[1]), new_qty: value(m[2]), reason: m[3] });
  if ((m = re(String.raw`^(\d[\d,]*) (.+?) (?:is |are |got |were |was )?(damaged|spoilt|spoiled|expired|stolen|lost|broken|missing)$`))) return write("adjust_stock", { name: tidy(m[2]), change: -value(m[1])!, reason: m[3][0].toUpperCase() + m[3].slice(1) });
  if ((m = re(String.raw`^(?:archive|stop selling|remove product|delete product) (.+)$`))) return write("archive_product", { name: tidy(m[1]), active: false });
  if ((m = re(String.raw`^(?:bring back|restore) (?:product )?(.+)$`))) return write("archive_product", { name: tidy(m[1]), active: true });

  // Money owed
  if ((m = re(`^(?:i|we) owe (.+?) ${N}(?: for .+)?$`))) return write("add_debt", { direction: "payable", name: tidy(m[1]), amount: value(m[2], m[3]) });
  if ((m = re(`^(.+?) owes? (?:me|us) ${N}(?: for .+)?$`)) && !/^(who|what|how)/i.test(m[1])) return write("add_debt", { direction: "receivable", name: tidy(m[1]), amount: value(m[2], m[3]) });
  if ((m = re(`^(?:i |we )?paid (?:my |the )?supplier,? (.+?) ${N}$`))) return write("pay_supplier", { name: tidy(m[1]), amount: value(m[2], m[3]) });

  if (/^(?:open|go to|take me to|where (?:is|do i|can i)|how do i (?:import|upload|download|export|connect|change)|import|upload|export|download)\b/.test(t)) {
    const page = Object.entries(PAGES).find(([, p]) => p.words.test(t));
    if (page) return { kind: "open", page: page[0] };
  }
  return null;
}
