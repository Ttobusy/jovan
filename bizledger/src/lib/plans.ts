/**
 * Subscription plans shown on the landing page, the pricing page and the
 * billing tab. Amounts are in Naira; Paystack takes kobo (x100).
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

export function planByCode(code: string | null | undefined): Plan | undefined {
  return PLANS.find((p) => p.code === code);
}

/** Naira -> kobo, the integer Paystack expects. */
export function toKobo(naira: number): number {
  return Math.round(naira * 100);
}

export const PLAN_FEATURES = [
  "Unlimited sales, expenses and products",
  "Gross and net profit calculated for you",
  "Customer and supplier debts with WhatsApp reminders",
  "Receipts you can print or send on WhatsApp",
  "Profit & loss, cash flow, best sellers and expense reports",
  "PDF and Excel export",
  "Your own logo, brand colour and receipt footer",
  "Team members with the right permissions",
  "Up to 3 businesses on one account",
];

export const FREE_TRIAL_COPY = {
  title: "14 days free",
  body: "Full access, no card required. If BizLedger does not save you time, walk away.",
};
