import type { Capability } from "@/lib/permissions";

/** The task bot's vocabulary, shared by the live app and the public demo. */

export type Period = "today" | "yesterday" | "week" | "month" | "last_month" | "year" | "last_year";

export const PERIOD_LABEL: Record<Period, string> = {
  today: "today",
  yesterday: "yesterday",
  week: "in the last 7 days",
  month: "this month",
  last_month: "last month",
  year: "this year",
  last_year: "last year",
};

export interface Detail {
  label: string;
  value: string;
}

export type ProposalStatus = "proposed" | "running" | "done" | "declined" | "failed";

/** Something the bot wants to do. Nothing happens until a person approves it. */
export interface Proposal {
  id: string;
  tool: WriteTool;
  title: string;
  details: Detail[];
  status: ProposalStatus;
  result?: string;
}

export interface BotReply {
  text: string;
  proposals: Proposal[];
  /** Drafted messages and shortcuts the person opens themselves. */
  links: Array<{ label: string; href: string }>;
  mode: "ai" | "basic";
}

export interface ChatTurn {
  role: "user" | "bot";
  text: string;
}

export const BOOK_TOOLS = [
  "record_expense",
  "record_sale",
  "record_debt_payment",
  "add_staff",
  "prepare_payroll",
  "adjust_pay",
  "mark_payroll_paid",
  "post_repeating_expenses",
  "create_reminder",
] as const;
/** Everything else on the dashboard. See propose-more.ts. */
export const MORE_TOOLS = [
  "add_product", "edit_product", "restock", "adjust_stock", "archive_product",
  "void_sale", "void_expense", "add_debt", "pay_supplier", "edit_debt",
  "edit_staff", "remove_staff", "manage_list", "edit_business", "toggle_feature",
  "add_member", "change_member_role", "remove_member",
] as const;
export const WRITE_TOOLS = [...BOOK_TOOLS, ...MORE_TOOLS] as const;
export type BookTool = (typeof BOOK_TOOLS)[number];
export type MoreTool = (typeof MORE_TOOLS)[number];
export type WriteTool = BookTool | MoreTool;

export const FIND_KINDS = ["products", "sales", "expenses", "receivables", "payables", "staff", "team", "expense_category", "product_category", "unit", "payment_method", "business", "features"] as const;
export type FindKind = (typeof FIND_KINDS)[number];
/** A record the bot can look up by name. */
export type Row = { id: string; name: string } & Record<string, unknown>;
export interface BestSeller { name: string; qty: number; revenue: number }
export type Args = Record<string, unknown>;

export interface SummaryView {
  sales: number;
  salesCount: number;
  grossProfit: number | null;
  expenses: number | null;
  netProfit: number | null;
  cash: number;
  owedToMe: number;
}
export interface DebtView {
  id: string;
  name: string;
  phone: string | null;
  balance: number;
  due: string | null;
  overdue: boolean;
}
export interface StockView {
  id: string;
  name: string;
  qty: number;
  threshold: number;
  price: number;
  tracked: boolean;
}
export interface PayrollView {
  period: string;
  runId: string | null;
  status: "none" | "draft" | "paid";
  staffCount: number;
  total: number;
  people: Array<{ itemId: string; name: string; base: number; bonus: number; deduction: number; net: number }>;
}
export interface RepeatingView {
  id: string;
  description: string;
  amount: number;
  due: string;
}

/** What the bot can see and do. The live app and the demo each provide one. */
export interface BotBackend {
  currency: string;
  businessName: string;
  /** False for sales staff: no costs, profit or expenses. */
  canSeeMoney: boolean;
  /** Owners only. */
  canSeePayroll: boolean;
  summary(period: Period): Promise<SummaryView>;
  debts(): Promise<DebtView[]>;
  stock(): Promise<StockView[]>;
  categories(): Promise<string[]>;
  payroll(): Promise<PayrollView>;
  repeatingDue(): Promise<RepeatingView[]>;
  allows(capability: Capability): boolean;
  find(kind: FindKind): Promise<Row[]>;
  bestSellers(): Promise<BestSeller[]>;
  /** Carry out an approved task. Returns a one-line result, or throws. */
  execute(tool: WriteTool, args: Args): Promise<string>;
}
