/**
 * Subscription plans shown on the landing page, the pricing page and the
 * billing tab. Amounts are in Naira; every feature is included on both plans.
 */

export interface Plan {
  code: "monthly" | "yearly";
  name: string;
  /** Monthly price in Naira, billed every month. */
  monthlyNaira: number;
  /** What the customer actually pays per billing cycle. */
  naira: number;
  interval: "monthly" | "yearly";
  savingPercent?: number;
  blurb: string;
}

export const PLANS: Plan[] = [
  {
    code: "monthly",
    name: "Monthly",
    monthlyNaira: 5000,
    naira: 5000,
    interval: "monthly",
    blurb: "Pay as you go. Cancel any time.",
  },
  {
    code: "yearly",
    name: "Yearly",
    monthlyNaira: 5000,
    naira: 50000,
    interval: "yearly",
    savingPercent: 17,
    blurb: "Two months free - best value.",
  },
];

export const TRIAL_DAYS = 14;

/** Stores on JOVAN use BizLedger free while they are connected. */
export const JOVAN_URL = process.env.NEXT_PUBLIC_JOVAN_URL ?? "https://jovanon.vercel.app";

export const JOVAN = {
  openStore: "https://jovanon.vercel.app/auth.html?mode=signup&role=vendor",
  settings: "https://jovanon.vercel.app/vendor-settings.html#bizledger",
};

/** AI answers each business gets a day before the bot uses its built-in commands. */
export const AI_REPLIES_PER_DAY = 15;

export function planByCode(code: string | null | undefined): Plan | undefined {
  return PLANS.find((p) => p.code === code);
}

/** Features included on every plan. Only list things that work. */
export const PLAN_FEATURES = [
  "Unlimited sales, expenses and products",
  "A task bot you name, which drafts entries for you to approve",
  "Payroll with bonuses, deductions and WhatsApp payslips",
  "Import from Excel, CSV and bank statements",
  "Orders from your website or till through an API key",
  "Gross and net profit calculated for you",
  "Customer and supplier debts with due dates and WhatsApp reminders",
  "Receipts you can print or send on WhatsApp",
  "Profit & loss, cash flow, best sellers and expense reports",
  "PDF and Excel export",
  "Your own logo, brand colour, currency and receipt footer",
  "Custom categories, units and payment methods",
  "Team members with the right permissions",
  "Light and dark mode",
];

export const FREE_TRIAL_COPY = {
  title: `${TRIAL_DAYS} days free`,
  body: "Full access for 14 days. Set up your shop and see if BizLedger fits the way you work.",
};
