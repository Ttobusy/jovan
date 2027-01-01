import { formatMoney, overduePhrase } from "@/lib/format";
import { BotQuestion, draftReminders, periodName, propose, type Draft } from "./propose";
import { PAGES, parseMore, type MoreIntent } from "./phrases";
import { PERIOD_LABEL, type Args, type BotBackend, type BotReply, type Period, type WriteTool } from "./types";

/**
 * The bot's built-in commands. They work with no AI key, cost nothing to run
 * and power the public demo. Anything they don't recognise, they say so.
 */

type Intent =
  | MoreIntent
  | { kind: "write"; tool: WriteTool; args: Args }
  | { kind: "summary"; period: Period; focus: "sales" | "expenses" | "profit" | "cash" | "all" }
  | { kind: "debts" | "stock" | "payroll" | "help" | "hello" }
  | { kind: "chase"; name?: string };

const AMOUNT = String.raw`(?:₦|n|ngn|naira)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|m|thousand|million)?\b(?:\s*naira)?`;

export function parseAmount(text: string): number | null {
  const m = new RegExp(AMOUNT, "i").exec(text);
  if (!m) return null;
  const unit = m[2]?.toLowerCase();
  const n = Number(m[1].replace(/,/g, ""));
  const scale = unit === "k" || unit === "thousand" ? 1e3 : unit === "m" || unit === "million" ? 1e6 : 1;
  return Number.isFinite(n) ? Math.round(n * scale * 100) / 100 : null;
}

function periodOf(t: string): Period {
  if (/yesterday/.test(t)) return "yesterday";
  if (/last month/.test(t)) return "last_month";
  if (/last year/.test(t)) return "last_year";
  if (/year/.test(t)) return "year";
  if (/month/.test(t)) return "month";
  if (/week|7 days/.test(t)) return "week";
  return "today";
}

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export function parseWhen(text: string, now = new Date()): { at: Date; rest: string } {
  const at = new Date(now);
  at.setHours(9, 0, 0, 0);
  const cut = (re: RegExp) => text.replace(re, " ").replace(/\s+/g, " ").trim();
  let m: RegExpExecArray | null;
  if (/\btomorrow\b/i.test(text)) {
    at.setDate(at.getDate() + 1);
    return { at, rest: cut(/\b(by |on )?tomorrow( morning)?\b/i) };
  }
  if ((m = /\bin (\d+) (day|week)s?\b/i.exec(text))) {
    at.setDate(at.getDate() + Number(m[1]) * (m[2].toLowerCase() === "week" ? 7 : 1));
    return { at, rest: cut(/\bin \d+ (day|week)s?\b/i) };
  }
  if ((m = new RegExp(`\\b(?:on |by |next |this )?(${DAYS.join("|")})\\b`, "i").exec(text))) {
    at.setDate(at.getDate() + ((DAYS.indexOf(m[1].toLowerCase()) - at.getDay() + 7) % 7 || 7));
    return { at, rest: cut(new RegExp(m[0], "i")) };
  }
  if ((m = /\b(?:on|by) the (\d{1,2})(?:st|nd|rd|th)?\b/i.exec(text)) && Number(m[1]) >= 1 && Number(m[1]) <= 31) {
    const day = Number(m[1]);
    // Roll to the next month that really has this day.
    for (let i = 0; i < 12; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() + i, day, 9);
      if (d.getDate() === day && d > now) return { at: d, rest: cut(new RegExp(m[0], "i")) };
    }
  }
  at.setDate(at.getDate() + 1);
  return { at, rest: text };
}

const WORDS = ["today", "yesterday", "month", "week", "year", "money", "profit", "sales", "expenses", "spent", "payroll", "stock", "products", "much", "made", "make"];

/** True when two words differ by one letter added, lost, changed or swapped. */
function near(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

/** "hw much did i make thismonht" as it was meant. Only used for questions. */
export function tidyWords(input: string): string {
  return input.toLowerCase()
    .replace(/\b(this|last)(month|week|year)\b/g, "$1 $2")
    .replace(/\b2day\b/g, "today").replace(/\b(yest|yday|ystday)\b/g, "yesterday").replace(/\bdis\b/g, "this").replace(/\bhw\b/g, "how").replace(/\b(wk)\b/g, "week")
    .replace(/[a-z]{4,}/g, (w) => (WORDS.includes(w) ? w : WORDS.find((k) => k.length > 4 && near(w, k)) ?? w));
}

const PERIOD_ONLY = /^(?:(?:and|what about|how about|for|in|ok|okay|so|then)\s+)*(?:the\s+)?(today|yesterday|(?:this|last|past) (?:month|week|year)|last 7 days)\b[\s?.!]*$/;

/**
 * Everyday ways to ask about money, tried when nothing else matched. A message
 * that is only a date carries on from the last question: "and last month?"
 */
function parseQuestion(input: string, before: string[]): Intent | null {
  const t = tidyWords(clean(input));
  if (PERIOD_ONLY.test(t)) {
    for (const earlier of [...before].reverse()) {
      const last = parseIntent(earlier) ?? parseQuestion(earlier, []);
      if (last?.kind === "summary") return { ...last, period: periodOf(t) };
    }
    return { kind: "summary", period: periodOf(t), focus: "all" };
  }
  if (/\d/.test(t.replace(/\b7 days\b/, ""))) return null; // an amount is something to record, not a question
  const known = parseIntent(t);
  if (known && known.kind !== "write") return known;
  if (/\b(make|made|making|gain|gained|income|earnings|money|take home)\b/.test(t) && /\b(how|what|show|tell|total|my|did|have|much)\b/.test(t))
    return { kind: "summary", period: periodOf(t), focus: "profit" };
  if (/\b(turnover|customers? (buy|bought)|orders?)\b/.test(t)) return { kind: "summary", period: periodOf(t), focus: "sales" };
  if (/\b(business|shop|store|company|things?)\b.*\b(doing|going|perform\w*)\b/.test(t)) return { kind: "summary", period: periodOf(t), focus: "all" };
  return null;
}

/** Things a shop spends on. “Fuel 18,500” is an expense; “Chidi 18,500” could be anything, so it is not guessed. */
const SPENDING = /\b(fuel|diesel|petrol|generator|gas|transport|delivery|logistics|loading|rent|internet|data|airtime|electricity|nepa|water|waste|repairs?|cleaning|security|packaging|nylon|stationery|printing|adverts?|tax|levy|lunch|food)\b/i;

const clean = (s: string) => s.replace(/^[\s,.:;-]+|[\s,.:;!?-]+$/g, "").trim();
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function parseIntent(input: string): Intent | null {
  const text = clean(input.replace(/^(please|pls|hey|ok|okay|can you|could you|kindly)\b[\s,]*/i, ""));
  const t = text.toLowerCase();
  let m: RegExpExecArray | null;
  if (!t) return null;

  if (/^(hi|hello|hey|good (morning|afternoon|evening))\b/.test(t) && t.length < 30) return { kind: "hello" };
  if (/^(help|what can you do|commands|how do you work)/.test(t)) return { kind: "help" };

  const more = parseMore(text);
  if (more) return more;

  if (/^remind me\b|^set a reminder/.test(t)) {
    const body = text.replace(/^(remind me|set a reminder)\s*(to|about|that|for)?\s*/i, "");
    const { at, rest } = parseWhen(body);
    const title = clean(rest.replace(/^(to|about|that)\s+/i, ""));
    return { kind: "write", tool: "create_reminder", args: { title: cap(title), due_at: at.toISOString() } };
  }

  if (/(pay ?roll|salar(y|ies)|wages)/.test(t)) {
    if (/(mark|sent|done|i('ve| have)? paid|has been paid|have been paid)/.test(t) && !/who|how|when|not|^(is|was|has)\b/.test(t))
      return { kind: "write", tool: "mark_payroll_paid", args: {} };
    if (/(prepare|run|start|do|create|draft|handle|process)\b/.test(t)) return { kind: "write", tool: "prepare_payroll", args: {} };
    if (!/\d/.test(t)) return { kind: "payroll" };
  }

  if ((m = /^(?:add|hire|new)(?: (?:a )?(?:new )?(?:staff|employee|worker))?:? +([\p{L}' .-]+?)(?:,? as (?:an? |the )?([\p{L} -]+?))?,? +(?:at|on|for|earning|with|salary|pay)\b.*?(\d.*)$/iu.exec(text)) && !/expense/.test(t))
    return { kind: "write", tool: "add_staff", args: { name: clean(m[1]), job_title: m[2] ? cap(clean(m[2])) : null, salary: parseAmount(m[3]) } };

  if ((m = new RegExp(`^(?:give|pay) (.+?) (?:an? |the )?${AMOUNT} bonus`, "i").exec(text)))
    return { kind: "write", tool: "adjust_pay", args: { name: clean(m[1]), bonus: parseAmount(text.slice(text.indexOf(m[1]) + m[1].length)) } };

  if ((m = new RegExp(`^(?:give|add)?\\s*(.+?)(?:'s)? (?:a )?(bonus|deduction)(?: of)? ${AMOUNT}`, "i").exec(text)) ||
      (m = new RegExp(`^(deduct) ${AMOUNT} from (.+)$`, "i").exec(text))) {
    const isDeduct = /deduct/i.test(m[1]) || /deduction/i.test(m[2] ?? "");
    const name = /^deduct$/i.test(m[1]) ? clean(m[4]).replace(/'s (pay|salary)$/i, "") : clean(m[1]);
    const value = parseAmount(/^deduct$/i.test(m[1]) ? text.slice(6) : text.slice(text.toLowerCase().indexOf(m[2].toLowerCase())));
    return { kind: "write", tool: "adjust_pay", args: { name, [isDeduct ? "deduction" : "bonus"]: value } };
  }

  if (/(repeating|recurring|regular) (expense|bill|cost)s?/.test(t)) return { kind: "write", tool: "post_repeating_expenses", args: {} };

  if (/who owes|owes? me|owed to me|outstanding|debtors?\b/.test(t)) return { kind: "debts" };
  if ((m = /^(?:remind|chase|follow up (?:with|on)|message)\s+(.+)$/i.exec(text))) {
    const who = clean(m[1]).replace(/ (to pay|about .*|for .*)$/i, "");
    return /^(everyone|all|debts?|customers|my (customers|debtors)|overdue.*|the .*)$/i.test(who) ? { kind: "chase" } : { kind: "chase", name: who };
  }

  if ((m = /^(?:record (?:a )?sale(?: of)?:?|i sold|we sold|sold|sell)\s+(.+)$/i.exec(text))) {
    let body = m[1];
    let customer: string | null = null;
    let paid: number | null = null;
    let method: string | null = null;
    const how = /,?\s*(?:(?:and )?paid )?(?:by|via|with|in) (cash|(?:bank )?transfer|pos|card|opay|palmpay|moniepoint|kuda)\.?$/i.exec(body);
    if (how) {
      method = how[1].replace(/^bank /i, "");
      body = body.slice(0, how.index);
    }
    const pm = /,?\s*(?:and )?(?:(?:he|she|they) )?paid\s+(.+)$/i.exec(body);
    if (pm) {
      paid = parseAmount(pm[1]);
      body = body.slice(0, pm.index);
    }
    const credit = /\s+on credit\b/i;
    if (credit.test(body)) {
      paid ??= 0;
      body = body.replace(credit, "");
    }
    const cm = /\s+to ([\p{L}' .-]+)$/iu.exec(body);
    if (cm) {
      customer = clean(cm[1]);
      body = body.slice(0, cm.index);
    }
    const items = body.split(/\s*(?:,| and )\s*/i).filter(Boolean).map((part) => {
      const im = /^(\d+(?:\.\d+)?)\s*(?:x|×|pcs|pieces of|packs? of|units? of)?\s*(.+?)(?:\s+(?:at|@)\s+(.+?)(?: each)?)?$/i.exec(part.trim());
      return im
        ? { qty: Number(im[1]), name: clean(im[2]), unit_price: im[3] ? parseAmount(im[3]) : null }
        : { qty: 1, name: clean(part), unit_price: null };
    });
    return { kind: "write", tool: "record_sale", args: { items, customer, paid, method } };
  }

  if ((m = new RegExp(`^(.+?) (?:has )?(?:just )?(?:paid|sent)(?: me)?(?: back)? ${AMOUNT}(.*)$`, "i").exec(text)) && !/^(i|we|i've|we've)$/i.test(m[1]))
    return { kind: "write", tool: "record_debt_payment", args: { name: clean(m[1]), amount: parseAmount(text.slice(m[1].length)) } };

  if (/\d/.test(t) && !/^(how|what|who|when|show)/.test(t) &&
      (m = new RegExp(`^(?:i |we )?(?:just )?(?:record|log|add|spent|spend|paid|pay|bought|expense:?)(?: an?)?(?: expense)?(?: of)?\\s*(.*)$`, "i").exec(text))) {
    const amount = parseAmount(m[1]);
    if (amount) {
      const repeats = /every month|monthly/i.exec(m[1]) ? "monthly" : /every week|weekly/i.exec(m[1]) ? "weekly" : /every year|yearly/i.exec(m[1]) ? "yearly" : "none";
      const yesterday = /\byesterday\b/i.test(m[1]);
      const what = clean(
        m[1].replace(/\b(yesterday|today)\b/gi, " ").replace(new RegExp(AMOUNT, "i"), " ").replace(/\b(every (month|week|year)|monthly|weekly|yearly)\b/gi, " ").replace(/\s+/g, " ").trim()
          .replace(/^(on|for|as|to)\s+/i, "").replace(/\s+(on|for|as|of|to)$/i, ""),
      );
      return { kind: "write", tool: "record_expense", args: { amount, description: cap(what || "Expense"), repeats, ...(yesterday ? { date: new Date(Date.now() - 86_400_000).toISOString() } : {}) } };
    }
  }

  if ((m = new RegExp(`^(\\D{3,60}?) ${AMOUNT}$`, "i").exec(text)) && SPENDING.test(m[1]) && !/^(how|what|who|when|show)/.test(t))
    return { kind: "write", tool: "record_expense", args: { amount: parseAmount(text.slice(m[1].length)), description: cap(clean(m[1])), repeats: "none" } };

  if (/stock|inventory|running (low|out)|restock/.test(t)) return { kind: "stock" };
  if (/profit|did (i|we) make|earn/.test(t)) return { kind: "summary", period: periodOf(t), focus: "profit" };
  if (/expense|spen[dt]|spending|cost/.test(t)) return { kind: "summary", period: periodOf(t), focus: "expenses" };
  if (/cash|receiv/.test(t)) return { kind: "summary", period: periodOf(t), focus: "cash" };
  if (/sale|sell|sold|revenue/.test(t)) return { kind: "summary", period: periodOf(t), focus: "sales" };
  if (/summary|report|how (are|is|was)|brief|today|numbers/.test(t)) return { kind: "summary", period: periodOf(t), focus: "all" };
  return null;
}

/** "Fuel 5k and remind me about rent on Friday" is two tasks; "2 milk and 1 rice" is one. */
export function splitTasks(text: string): string[] {
  const parts = text.split(/\s*(?:[;\n]|\.\s+|,?\s+(?:and|then)\s+(?=(?:also |then )?(?:remind|record|log|add|restock|void|cancel|change|set|rename|archive|hide|make|remove|i |we |prepare|run|mark|chase|follow|show|spent|paid|pay|sold|hire|deduct|give)\b))\s*/i)
    .map((p) => p.replace(/^((and|also|then)\s+)+/i, "").trim())
    .filter(Boolean);
  return parts.length > 1 && parts.every((p) => parseIntent(p)) ? parts.slice(0, 6) : [text];
}

export interface CommandResult extends Omit<BotReply, "proposals"> {
  drafts: Draft[];
}

export async function runCommands(b: BotBackend, input: string, before: string[] = []): Promise<CommandResult> {
  const out: CommandResult = { text: "", drafts: [], links: [], mode: "basic" };
  const lines: string[] = [];
  const money = (n: number) => formatMoney(n, { currency: b.currency, compactDecimals: true });

  for (const task of splitTasks(input.trim().slice(0, 1000))) {
    // A question is read again with its spelling tidied; a task to record never is.
    const intent = PERIOD_ONLY.test(tidyWords(clean(task))) ? parseQuestion(task, before) : (parseIntent(task) ?? parseQuestion(task, before));
    try {
      if (!intent) {
        lines.push("I didn't get that. You can ask “how much did I make this month?”, “what did I spend last week?” or “who owes me?”, or tell me something to write up, like “spent 5,000 on fuel”.");
        continue;
      }
      switch (intent.kind) {
        case "hello":
          lines.push("Hello. Tell me what happened in the business and I'll write it up for you to approve.");
          break;
        case "help":
          lines.push(
            "I can do almost everything on your dashboard:\n• Sales, expenses, payments and debts\n• Products, prices, restocking and stock counts\n• Payroll, bonuses and staff records\n• Undoing a sale or expense\n• Your team, settings and reminders\nI never move money, and nothing is saved until you approve it.",
          );
          break;
        case "write":
          if (intent.tool === "adjust_pay" && b.canSeePayroll) {
            const p = await b.payroll();
            if (p.status === "none" && p.staffCount) {
              out.drafts.push(await propose(b, "prepare_payroll", {}));
              lines.push(`${periodName(p.period)} payroll isn't prepared yet. Approve it first, then tell me about ${intent.args.name} again.`);
              break;
            }
          }
          out.drafts.push(await propose(b, intent.tool, intent.args));
          break;
        case "open": {
          const page = PAGES[intent.page];
          lines.push("That one is done on its own page. Here is the way there.");
          out.links.push({ label: page.label, href: page.href });
          break;
        }
        case "best": {
          if (!b.canSeeMoney) lines.push("Only a manager or the owner can see that.");
          else {
            const top = await b.bestSellers();
            lines.push(top.length ? "Your best sellers this month:\n" + top.map((x) => `• ${x.name}: ${x.qty} sold, ${money(x.revenue)}`).join("\n") : "No sales yet this month.");
          }
          break;
        }
        case "list": {
          const private_ = { staff: "payroll.manage", expenses: "expenses.view", payables: "expenses.view" } as const;
          const need = private_[intent.what as keyof typeof private_];
          if (need && !b.allows(need)) {
            lines.push("Your role can't see that.");
            break;
          }
          const rows = await b.find(intent.what);
          const shown = rows.slice(0, 8).map((r) => {
            const amount = r.balance ?? r.total ?? r.amount ?? r.salary ?? r.selling_price;
            const role = r.role ? { owner: "Owner", manager: "Manager", sales: "Sales staff" }[String(r.role)] : null;
            return `• ${r.name}${role ? `: ${role}` : amount != null ? `: ${money(Number(amount))}` : ""}`;
          });
          lines.push(rows.length ? shown.join("\n") + (rows.length > 8 ? `\n• and ${rows.length - 8} more` : "") : intent.what === "payables" ? "You don't owe anyone right now." : "Nothing there yet.");
          break;
        }
        case "summary": {
          const s = await b.summary(intent.period);
          const when = PERIOD_LABEL[intent.period];
          if ((intent.focus === "profit" || intent.focus === "expenses") && !b.canSeeMoney) {
            lines.push("Only a manager or the owner can see that.");
          } else if (intent.focus === "sales") {
            lines.push(`You sold ${money(s.sales)} ${when}, across ${s.salesCount} ${s.salesCount === 1 ? "sale" : "sales"}.`);
          } else if (intent.focus === "expenses") {
            lines.push(`Running costs ${when} come to ${money(s.expenses ?? 0)}.`);
          } else if (intent.focus === "cash") {
            lines.push(`${money(s.cash)} came in ${when}. Customers still owe you ${money(s.owedToMe)}.`);
          } else if (intent.focus === "profit") {
            const net = s.netProfit ?? 0;
            lines.push(
              s.salesCount || s.expenses
                ? `You ${net < 0 ? "lost" : "made"} ${money(Math.abs(net))} ${when}. That is ${money(s.sales)} in sales, less the cost of goods and ${money(s.expenses ?? 0)} of running costs.`
                : `Nothing is recorded ${when} yet, so there is no profit to show.`,
            );
          } else if (b.canSeeMoney) {
            const net = s.netProfit ?? 0;
            lines.push(
              `You sold ${money(s.sales)} ${when}. After the cost of goods and ${money(s.expenses ?? 0)} of running costs, you ${net < 0 ? "lost" : "made"} ${money(Math.abs(net))}.`,
            );
          } else {
            lines.push(`You sold ${money(s.sales)} ${when}, and ${money(s.cash)} came in.`);
          }
          break;
        }
        case "debts": {
          const d = await b.debts();
          if (!d.length) lines.push("Nobody owes you money right now.");
          else {
            // One line per person, with the date of their oldest late balance.
            const byName = new Map<string, { name: string; balance: number; late: string | null }>();
            for (const x of d) {
              const row = byName.get(x.name) ?? { name: x.name, balance: 0, late: null };
              row.balance += x.balance;
              if (x.overdue && x.due && (!row.late || x.due < row.late)) row.late = x.due;
              byName.set(x.name, row);
            }
            const people = [...byName.values()].sort((a, c) => c.balance - a.balance);
            const late = people.filter((x) => x.late);
            lines.push(
              `Customers owe you ${money(d.reduce((a, x) => a + x.balance, 0))}.` +
                (late.length ? ` ${late.length} ${late.length === 1 ? "is" : "are"} overdue.` : " Nothing is overdue.") +
                "\n" +
                people.slice(0, 6).map((x) => `• ${x.name}: ${money(x.balance)}${x.late ? `, ${overduePhrase(x.late).toLowerCase()}` : ""}`).join("\n") +
                (people.length > 6 ? `\n• and ${people.length - 6} more` : ""),
            );
          }
          break;
        }
        case "stock": {
          const low = (await b.stock()).filter((x) => x.tracked && x.qty <= x.threshold);
          lines.push(
            low.length
              ? `${low.length} ${low.length === 1 ? "product needs" : "products need"} restocking:\n` + low.slice(0, 8).map((x) => `• ${x.name}: ${x.qty} left`).join("\n")
              : "Every product is above its low-stock level.",
          );
          break;
        }
        case "payroll": {
          if (!b.canSeePayroll) {
            lines.push("Payroll is private to the owner.");
            break;
          }
          const p = await b.payroll();
          const month = periodName(p.period);
          lines.push(
            p.status === "paid"
              ? `${month} payroll is done: ${money(p.total)} paid.`
              : p.status === "draft"
                ? `${month} payroll is prepared but not paid yet: ${money(p.total)} for ${p.people.length} ${p.people.length === 1 ? "person" : "people"}.`
                : p.staffCount
                  ? `${month} payroll hasn't been started. It should come to ${money(p.total)} for ${p.staffCount} ${p.staffCount === 1 ? "person" : "people"}. Say “prepare payroll” and I'll draft it.`
                  : "You have no staff on file yet. Tell me, for example, “add Ada as cashier at 80,000”.",
          );
          break;
        }
        case "chase": {
          const rows = await draftReminders(b, intent.name);
          if (!rows.length) lines.push("Nobody owes you money right now, so there is no one to remind.");
          else {
            lines.push(
              rows.length === 1
                ? `Here is a reminder for ${rows[0].name}. It opens in WhatsApp for you to check and send.`
                : `I drafted ${rows.length} reminders. Each one opens in WhatsApp for you to check and send.`,
            );
            out.links.push(...rows.map((r) => ({ label: `${r.name}, ${money(r.total)}`, href: r.href })));
          }
          break;
        }
      }
    } catch (error) {
      if (!(error instanceof BotQuestion)) throw error;
      lines.push(error.message);
    }
  }

  if (out.drafts.length) lines.unshift(out.drafts.length === 1 ? "Here it is. Check it and approve." : `I wrote up ${out.drafts.length} tasks. Approve the ones that are right.`);
  out.text = lines.join("\n\n");
  return out;
}
