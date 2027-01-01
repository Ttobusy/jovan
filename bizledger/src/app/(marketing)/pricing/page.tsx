import { PriceSlip } from "@/components/marketing/price-slip";
import { COMPANY } from "@/content/company";
import { AI_REPLIES_PER_DAY, PLAN_FEATURES, TRIAL_DAYS } from "@/lib/plans";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta("Pricing", `₦5,000 a month or ₦50,000 a year for the whole business. ${TRIAL_DAYS} days free, no card needed.`, "/pricing");

const QUESTIONS = [
  ["What happens after the free days?", "Online payment is not switched on yet. Write to us before your free days end and we will agree monthly or yearly with you directly. Your records stay where they are."],
  ["Do I pay for each member of staff?", "No. Add as many people as you need."],
  ["Is there a limit on the task bot?", `The bot answers up to ${AI_REPLIES_PER_DAY} free-form messages a day for each business using AI. After that it switches to its built-in commands, such as “spent 5,000 on fuel” and “prepare payroll”, which have no limit.`],
  ["Can I run more than one business?", "Yes, up to 3 on one account. Each has its own books and its own subscription."],
  ["Can I take my records out?", "Yes. Reports export to PDF and Excel, and the owner can download every record from Settings."],
];

export default function PricingPage() {
  return (
    <>
      <section className="bg-field text-white">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-16 sm:px-8 lg:grid-cols-2 lg:py-24">
          <div>
            <h1 className="max-w-[10ch] font-display text-[clamp(2.8rem,7vw,6rem)] font-bold leading-[0.95] tracking-[-0.035em]">One price for the whole shop</h1>
            <p className="mt-6 max-w-md text-xl leading-relaxed text-white/90">Try all of it for {TRIAL_DAYS} days. Paying by the year costs the same as ten months.</p>
          </div>
          <div className="flex justify-center"><PriceSlip /></div>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
        <h2 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">What is included</h2>
        <ul className="mt-8 gap-x-16 md:columns-2">
          {PLAN_FEATURES.map((f) => <li key={f} className="break-inside-avoid border-b border-border-strong/60 py-3.5 text-lg">{f}</li>)}
        </ul>
      </section>
      <section className="bg-surface py-20">
        <div className="mx-auto max-w-3xl px-5 sm:px-8">
          <h2 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">Before you pay</h2>
          <dl className="mt-8 divide-y divide-border-strong/60">
            {QUESTIONS.map(([q, a]) => <div key={q} className="py-6"><dt className="text-xl font-semibold">{q}</dt><dd className="mt-2 text-lg leading-relaxed text-muted">{a}</dd></div>)}
          </dl>
          {COMPANY.email && <p className="mt-6 text-lg">Something else? <a href={`mailto:${COMPANY.email}`} className="font-semibold text-accent-ink underline underline-offset-4">{COMPANY.email}</a></p>}
        </div>
      </section>
    </>
  );
}
