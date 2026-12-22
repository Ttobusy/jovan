import Link from "next/link";
import { Check, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FREE_TRIAL_COPY, PLAN_FEATURES, PLANS, TRIAL_DAYS } from "@/lib/plans";

export const metadata = {
  title: "Pricing",
  description:
    "One price, every feature. 14 days free, no card required. Pay monthly or yearly with Paystack.",
};

const ALL_FEATURES: Array<{ label: string; note?: string }> = [
  { label: "Unlimited sales, expenses and products" },
  { label: "Gross and net profit calculated for you" },
  { label: "Customer and supplier debts with due dates" },
  { label: "One-tap WhatsApp debt reminders" },
  { label: "Receipts you can print or send on WhatsApp" },
  { label: "Profit & loss, cash flow, best sellers, expenses" },
  { label: "PDF and Excel export" },
  { label: "Your own logo, brand colour and receipt footer" },
  { label: "Custom categories, units and payment methods" },
  { label: "Team members with the right permissions" },
  { label: "Up to 3 businesses on one account" },
  { label: "Light and dark mode" },
  { label: "Works on phone, tablet and desktop" },
  { label: "Email support" },
];

const FAQS = [
  {
    q: "Is there really no card required?",
    a: `Yes. You get ${TRIAL_DAYS} days of full access without entering a card. If you do nothing, the account pauses - we do not charge you.`,
  },
  {
    q: "What happens to my data if I stop paying?",
    a: "Your records stay. You can log in, read and export everything. Recording new sales resumes as soon as you pay again.",
  },
  {
    q: "Can I switch between monthly and yearly?",
    a: "Yes, any time from Settings → Billing. When you switch to yearly we credit what you have already paid.",
  },
  {
    q: "How does Paystack payment work?",
    a: "You pay with your card, bank transfer or USSD through Paystack. We receive a confirmation and your plan updates immediately.",
  },
  {
    q: "Are there fees on my sales?",
    a: "No. BizLedger never takes a cut of your sales. Paystack's own transaction charges apply to your payment for the subscription and nothing else.",
  },
  {
    q: "Can I use it for more than one business?",
    a: "Yes - up to three businesses on one account, each with its own sales, stock, debts and reports.",
  },
];

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="mx-auto max-w-2xl text-center">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent-ink">Pricing</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-5xl">
          One price. Every feature.
        </h1>
        <p className="mt-4 text-muted">
          {FREE_TRIAL_COPY.body} No per-sale fees, no features held back for a higher tier.
        </p>
      </div>

      {/* Plans */}
      <div className="mx-auto mt-10 grid max-w-4xl gap-5 sm:grid-cols-2">
        {PLANS.map((plan) => (
          <div
            key={plan.code}
            className={`card flex flex-col ${
              plan.code === "yearly" ? "border-accent/60 ring-2 ring-accent/25" : ""
            }`}
          >
            <div className="card-pad border-b border-border">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold">{plan.name}</h2>
                {plan.savingPercent && (
                  <span className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent-ink">
                    Save {plan.savingPercent}%
                  </span>
                )}
              </div>
              <p className="mt-4">
                <span className="tnum text-4xl font-bold tracking-tight">
                  ₦{plan.naira.toLocaleString("en-NG")}
                </span>
                <span className="text-muted"> / {plan.interval}</span>
              </p>
              <p className="mt-1.5 text-sm text-muted">
                {plan.code === "yearly"
                  ? `That is ₦${plan.naira.toLocaleString("en-NG")} a year - about ₦${Math.round(
                      plan.naira / 12,
                    ).toLocaleString("en-NG")} a month.`
                  : `${plan.blurb}`}
              </p>
            </div>

            <div className="card-pad flex flex-1 flex-col">
              <ul className="flex-1 space-y-2.5 text-sm">
                {PLAN_FEATURES.map((feature) => (
                  <li key={feature} className="flex gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-positive" aria-hidden />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
              <Button
                href="/signup"
                variant={plan.code === "yearly" ? "primary" : "secondary"}
                size="lg"
                block
                className="mt-6"
              >
                Start {TRIAL_DAYS} days free
              </Button>
              <p className="mt-2.5 text-center text-xs text-faint">
                No card needed to start
              </p>
            </div>
          </div>
        ))}
      </div>

      <p className="mx-auto mt-6 max-w-2xl text-center text-sm text-muted">
        Both plans include every feature listed below. The only difference is how often you pay.
      </p>

      {/* Full feature comparison */}
      <section className="mt-14">
        <h2 className="text-center text-2xl font-bold tracking-tight sm:text-3xl">
          Everything included
        </h2>
        <div className="card mt-6 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-surface-2 text-left text-xs font-semibold uppercase tracking-wide text-faint">
                <th scope="col" className="px-4 py-3">
                  Feature
                </th>
                <th scope="col" className="px-4 py-3 text-center">
                  Monthly
                </th>
                <th scope="col" className="px-4 py-3 text-center">
                  Yearly
                </th>
              </tr>
            </thead>
            <tbody>
              {ALL_FEATURES.map((feature) => (
                <tr key={feature.label} className="border-b border-border last:border-0">
                  <td className="px-4 py-3">
                    {feature.label}
                    {feature.note && (
                      <span className="block text-xs text-faint">{feature.note}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <Check className="mx-auto size-4 text-positive" aria-label="Included" />
                  </td>
                  <td className="px-4 py-3 text-center">
                    <Check className="mx-auto size-4 text-positive" aria-label="Included" />
                  </td>
                </tr>
              ))}
              <tr className="bg-surface-2">
                <td className="px-4 py-3 font-semibold">Price</td>
                <td className="tnum px-4 py-3 text-center font-semibold">
                  ₦{PLANS[0].naira.toLocaleString("en-NG")}/mo
                </td>
                <td className="tnum px-4 py-3 text-center font-semibold">
                  ₦{PLANS[1].naira.toLocaleString("en-NG")}/yr
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-faint">
          <Minus className="size-3" aria-hidden />
          Nothing is held back. Every plan gets every feature.
        </p>
      </section>

      {/* FAQ */}
      <section className="mt-16">
        <h2 className="text-center text-2xl font-bold tracking-tight sm:text-3xl">
          Questions people actually ask
        </h2>
        <div className="mx-auto mt-6 max-w-3xl space-y-3">
          {FAQS.map((item) => (
            <details key={item.q} className="card group px-4 py-3.5 sm:px-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold sm:text-base">
                {item.q}
                <span
                  aria-hidden
                  className="text-faint transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="mt-2.5 text-sm leading-relaxed text-muted">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="mt-16">
        <div className="rounded-3xl bg-navy px-6 py-12 text-center text-white sm:px-12">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Try it free for {TRIAL_DAYS} days
          </h2>
          <p className="mx-auto mt-3 max-w-lg text-white/75">
            Full access, no card. Set up your business, record a few sales and see whether your
            numbers make sense.
          </p>
          <Button
            href="/signup"
            size="lg"
            className="mt-6 bg-accent text-white hover:bg-accent-hover dark:bg-accent dark:text-navy"
          >
            Create free account
          </Button>
          <p className="mt-4 text-sm text-white/60">
            Already have an account?{" "}
            <Link href="/login" className="font-semibold text-white underline">
              Sign in
            </Link>
          </p>
        </div>
      </section>
    </div>
  );
}
