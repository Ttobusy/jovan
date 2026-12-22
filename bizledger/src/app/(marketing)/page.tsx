import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  BadgeCheck,
  Check,
  Clock,
  HandCoins,
  MessageCircle,
  Package,
  Palette,
  Receipt,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { FREE_TRIAL_COPY, PLAN_FEATURES, PLANS, TRIAL_DAYS } from "@/lib/plans";

export const metadata = {
  title: "BizLedger - Know your numbers",
  description:
    "Record a sale in 15 seconds. See your profit, stock and debts in plain language. Built for small businesses that do not have an accountant.",
};

const FEATURES = [
  {
    icon: Clock,
    title: "Record a sale in 15 seconds",
    body: "Tap your products, take the money, print or WhatsApp the receipt. No typing, no accountant talk.",
  },
  {
    icon: TrendingUp,
    title: "Profit calculated for you",
    body: "Gross profit and net profit update the moment you sell. You always know what you actually made.",
  },
  {
    icon: Package,
    title: "Stock that counts itself",
    body: "Selling reduces stock automatically. Set a threshold and get told when it is time to restock.",
  },
  {
    icon: HandCoins,
    title: "Debts you will not forget",
    body: "Customer and supplier balances, due dates, overdue list and a one-tap WhatsApp reminder.",
  },
  {
    icon: Receipt,
    title: "Receipts people can read",
    body: "Print it, or send it on WhatsApp in one tap. Your logo, your colours, your footer.",
  },
  {
    icon: BarChart3,
    title: "Reports without the jargon",
    body: "Profit and loss, cash flow, best sellers and spending. Export to PDF or Excel when you need them.",
  },
  {
    icon: Users,
    title: "The right eyes only",
    body: "Sales staff can record sales fast, but cost prices and profit stay with the owner and manager.",
  },
  {
    icon: ShieldCheck,
    title: "Every business stays private",
    body: "Your data belongs to your business alone. Nothing is shared, ever.",
  },
  {
    icon: Palette,
    title: "Set up your way",
    body: "Logo, brand colour, currency, categories, units and receipt footer - no code, no developer.",
  },
];

const STEPS = [
  {
    number: "1",
    title: "Set up in two minutes",
    body: "Pick what you do - shop, restaurant, salon, pharmacy or services. We load the right categories and starter products.",
  },
  {
    number: "2",
    title: "Add your products",
    body: "Name, price, how many you have. Import a list if you already have one in a spreadsheet.",
  },
  {
    number: "3",
    title: "Record sales as they happen",
    body: "One big button. Tap, tap, save. Your stock, profit and cash update by themselves.",
  },
  {
    number: "4",
    title: "Know your numbers",
    body: "Open the dashboard and see what you made today, this week or this month - and how it compares.",
  },
];

const QUIZZES = [
  {
    quote:
      "I used to know how much I sold but not how much I kept. Now I check the dashboard before I sleep.",
    name: "Chidi",
    role: "Owner, electronics shop",
  },
  {
    quote:
      "My sales girl records sales on her phone. I see the profit. She never sees the cost price.",
    name: "Amara",
    role: "Owner, fashion store",
  },
  {
    quote:
      "The WhatsApp reminder gets my customers to pay. I got back about two hundred thousand last month.",
    name: "Tunde",
    role: "Owner, building supplies",
  },
];

export default function LandingPage() {
  return (
    <>
      {/* ── Hero ─────────────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(13,148,136,0.14),transparent_55%)]"
        />
        <div className="mx-auto max-w-6xl px-4 pb-14 pt-12 sm:px-6 sm:pb-20 sm:pt-20">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft px-3 py-1 text-xs font-semibold text-accent-ink">
              <BadgeCheck className="size-3.5" />
              {TRIAL_DAYS} days free · no card required
            </span>

            <h1 className="mt-5 text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl">
              Know exactly what your business{" "}
              <span className="text-accent-ink">actually made.</span>
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
              Record a sale in seconds, keep stock moving, chase debts on WhatsApp, and see your
              profit without waiting for an accountant.
            </p>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Button href="/signup" size="lg">
                Start free trial
                <ArrowRight className="size-4" />
              </Button>
              <Button href="/pricing" variant="secondary" size="lg">
                See pricing
              </Button>
            </div>

            <p className="mt-4 text-sm text-faint">
              {FREE_TRIAL_COPY.body}
            </p>
          </div>

          {/* Dashboard preview */}
          <div className="mt-12 rounded-2xl border border-border bg-surface p-3 shadow-2xl shadow-navy/10 sm:mt-16 sm:p-4">
            <div className="rounded-xl bg-canvas p-4 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-faint">Today</p>
                  <p className="mt-0.5 text-lg font-bold">Chidi Stores</p>
                </div>
                <span className="rounded-full bg-positive-soft px-3 py-1 text-xs font-semibold text-positive">
                  +12% vs yesterday
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  { label: "Sales", value: "₦184,500", tone: "text-ink" },
                  { label: "Gross profit", value: "₦61,200", tone: "text-positive" },
                  { label: "Cash received", value: "₦150,000", tone: "text-ink" },
                  { label: "Money owed to me", value: "₦34,500", tone: "text-warning" },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-xl border border-border bg-surface p-3">
                    <p className="text-[11px] font-medium text-muted">{stat.label}</p>
                    <p className={`tnum mt-1 text-base font-bold sm:text-lg ${stat.tone}`}>
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-surface p-3">
                  <p className="text-[11px] font-semibold text-muted">Recent sales</p>
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {[
                      ["INV-1042", "₦12,500", "Paid"],
                      ["INV-1041", "₦4,000", "Paid"],
                      ["INV-1040", "₦33,500", "Part paid"],
                    ].map(([no, amount, status]) => (
                      <li key={no} className="flex items-center justify-between gap-2">
                        <span className="tnum font-medium">{no}</span>
                        <span className="tnum text-muted">{amount}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            status === "Paid"
                              ? "bg-positive-soft text-positive"
                              : "bg-warning-soft text-warning"
                          }`}
                        >
                          {status}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-border bg-surface p-3">
                  <p className="text-[11px] font-semibold text-muted">Low stock</p>
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {[
                      ["Peak Milk 900g", "4 left"],
                      ["Indomie Chicken", "0 left"],
                      ["Dettol 700ml", "6 left"],
                    ].map(([name, qty]) => (
                      <li key={name} className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium">{name}</span>
                        <span className="shrink-0 rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning">
                          {qty}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Social proof strip ──────────────────────────────── */}
      <section className="border-y border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-8 gap-y-3 px-4 py-5 text-center sm:px-6">
          {[
            "Shops",
            "Restaurants",
            "Salons",
            "Pharmacies",
            "Repairs",
            "Wholesale",
          ].map((type) => (
            <span key={type} className="text-sm font-semibold text-faint">
              {type}
            </span>
          ))}
        </div>
      </section>

      {/* ── Features ─────────────────────────────────────────── */}
      <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6 sm:py-20">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-wide text-accent-ink">Features</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            Everything a small business needs. Nothing it does not.
          </h2>
          <p className="mt-3 text-muted">
            No modules you will never open. No words you need to look up.
          </p>
        </div>

        <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <div
                key={feature.title}
                className="card card-pad flex flex-col gap-3 transition-transform hover:-translate-y-0.5"
              >
                <span className="flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
                  <Icon className="size-5" />
                </span>
                <h3 className="font-semibold">{feature.title}</h3>
                <p className="text-sm leading-relaxed text-muted">{feature.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* ── How it works ─────────────────────────────────────── */}
      <section id="how" className="scroll-mt-20 border-y border-border bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-wide text-accent-ink">
              How it works
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
              From sign-up to your first sale in five minutes.
            </h2>
          </div>

          <ol className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step) => (
              <li key={step.number} className="card card-pad">
                <span className="flex size-8 items-center justify-center rounded-full bg-navy text-sm font-bold text-white">
                  {step.number}
                </span>
                <h3 className="mt-3 font-semibold">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ── Roles ────────────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="grid gap-8 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-accent-ink">
              Permissions
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
              Your staff work fast. Your numbers stay yours.
            </h2>
            <p className="mt-3 leading-relaxed text-muted">
              Every action is checked on the server, not just hidden on the screen. Hiding a button
              is not security - so we do not rely on it.
            </p>
            <ul className="mt-6 space-y-3">
              {[
                "Owners see everything: profit, costs, settings and billing.",
                "Managers handle stock, expenses, debts and reports.",
                "Sales staff record sales in seconds - cost prices and profit never reach their screen.",
              ].map((line) => (
                <li key={line} className="flex gap-3 text-sm">
                  <Check className="mt-0.5 size-4 shrink-0 text-accent-ink" />
                  <span className="text-muted">{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="card p-4 sm:p-5">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs font-semibold uppercase tracking-wide text-faint">
                  <th className="py-2 pr-3">Can do</th>
                  <th className="py-2 text-center">Owner</th>
                  <th className="py-2 text-center">Manager</th>
                  <th className="py-2 text-center">Sales</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["Record a sale", true, true, true],
                  ["See cost price", true, true, false],
                  ["See profit", true, true, false],
                  ["Manage stock", true, true, false],
                  ["Record expenses", true, true, false],
                  ["Change settings", true, false, false],
                ].map(([label, owner, manager, sales]) => (
                  <tr key={label as string} className="border-b border-border last:border-0">
                    <td className="py-2.5 pr-3 font-medium">{label}</td>
                    {[owner, manager, sales].map((allowed, i) => (
                      <td key={i} className="py-2.5 text-center">
                        {allowed ? (
                          <Check className="mx-auto size-4 text-positive" aria-label="Yes" />
                        ) : (
                          <span className="text-faint" aria-label="No">
                            –
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ── Testimonials ─────────────────────────────────────── */}
      <section className="border-y border-border bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Owners who stopped guessing.
          </h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {QUIZZES.map((item) => (
              <figure key={item.name} className="card card-pad flex flex-col">
                <MessageCircle className="size-5 text-accent-ink" aria-hidden />
                <blockquote className="mt-3 flex-1 text-sm leading-relaxed">
                  “{item.quote}”
                </blockquote>
                <figcaption className="mt-4 border-t border-border pt-3 text-sm">
                  <span className="font-semibold">{item.name}</span>
                  <span className="block text-xs text-muted">{item.role}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* ── Pricing preview ──────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-wide text-accent-ink">Pricing</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            One price. Every feature.
          </h2>
          <p className="mt-3 text-muted">
            No per-sale fees, no upsells hiding behind a “Pro” badge.
          </p>
        </div>

        <div className="mx-auto mt-9 grid max-w-3xl gap-4 sm:grid-cols-2">
          {PLANS.map((plan) => (
            <div
              key={plan.code}
              className={`card card-pad flex flex-col ${
                plan.code === "yearly" ? "border-accent/50 ring-1 ring-accent/30" : ""
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-semibold">{plan.name}</h3>
                {plan.savingPercent && (
                  <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent-ink">
                    Save {plan.savingPercent}%
                  </span>
                )}
              </div>
              <p className="mt-3">
                <span className="tnum text-3xl font-bold">
                  ₦{plan.naira.toLocaleString("en-NG")}
                </span>
                <span className="text-sm text-muted"> / {plan.interval}</span>
              </p>
              <p className="mt-1 text-sm text-muted">{plan.blurb}</p>
              <ul className="mt-4 flex-1 space-y-2 text-sm">
                {PLAN_FEATURES.slice(0, 5).map((feature) => (
                  <li key={feature} className="flex gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-positive" />
                    <span className="text-muted">{feature}</span>
                  </li>
                ))}
              </ul>
              <Button
                href="/signup"
                variant={plan.code === "yearly" ? "primary" : "secondary"}
                className="mt-5"
                block
              >
                Start free trial
              </Button>
            </div>
          ))}
        </div>

        <p className="mt-5 text-center text-sm text-muted">
          <Link href="/pricing" className="font-semibold text-accent-ink hover:underline">
            Compare plans in full
          </Link>
        </p>
      </section>

      {/* ── Final CTA ────────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <div className="overflow-hidden rounded-3xl bg-navy px-6 py-12 text-center text-white sm:px-12 sm:py-16">
          <h2 className="mx-auto max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">
            Start tonight. Record your first sale in five minutes.
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-white/75">
            {TRIAL_DAYS} days free, no card required. Keep your data even if you decide not to
            continue.
          </p>
          <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
            <Button
              href="/signup"
              size="lg"
              className="bg-accent text-white hover:bg-accent-hover dark:bg-accent dark:text-navy dark:hover:bg-accent-hover"
            >
              Create free account
              <ArrowRight className="size-4" />
            </Button>
            <Button
              href="/pricing"
              variant="secondary"
              size="lg"
              className="border-white/25 bg-white/10 text-white hover:bg-white/20"
            >
              See pricing
            </Button>
          </div>
          <p className="mt-4 flex items-center justify-center gap-1.5 text-sm text-white/60">
            <Smartphone className="size-4" />
            Works on any phone, tablet or computer.
          </p>
        </div>
      </section>
    </>
  );
}
