import Link from "next/link";
import { JovanLink } from "@/components/marketing/jovan-link";
import { PriceSlip } from "@/components/marketing/price-slip";
import { COMPANY } from "@/content/company";
import { AI_REPLIES_PER_DAY, PLAN_FEATURES, TRIAL_DAYS } from "@/lib/plans";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta("Pricing", `₦5,000 a month or ₦50,000 a year for the whole business. ${TRIAL_DAYS} days free, no card needed. Free with a connected JOVAN store.`, "/pricing");

const STEPS = [
  ["Open your store on JOVAN", "JOVAN is a Nigerian marketplace where you build your own online store. Opening one is free."],
  ["Make a key in BizLedger", "Create your BizLedger account, open Connect and make a key named JOVAN."],
  ["Paste it in JOVAN", "In your JOVAN store, open Settings and paste the key in the BizLedger card. Paid orders then arrive here by themselves."],
];

const QUESTIONS = [
  ["Is it really free with JOVAN?", "Yes. You do not pay for BizLedger for the business you connect, as long as your JOVAN store stays connected. You get everything in it. JOVAN takes a commission on each sale you make there, from 7% to 20% depending on what you sell, and nothing when you have not sold."],
  ["What happens after the free days?", "Choose monthly or yearly in Settings, under Billing, and pay there. Paying before your free days end does not use them up: the time you pay for is added after them. If you don’t pay, you can keep recording for 7 more days. Then new records stop until you choose a plan or connect a JOVAN store. You can still read, print and download everything you recorded."],
  ["Will you charge me again without asking?", "No. Each payment covers one month or one year and then stops. We remind you in the app before it ends."],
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
            <p className="mt-6 max-w-md text-xl leading-relaxed text-white/90">Try all of it for {TRIAL_DAYS} days. Paying by the year costs the same as ten months. <a href="#jovan" className="font-semibold text-white underline underline-offset-4">With a JOVAN store it is ₦0.</a></p>
          </div>
          <div className="flex justify-center"><PriceSlip /></div>
        </div>
      </section>
      <section id="jovan" className="scroll-mt-16 bg-slip-mint py-16 text-slip-ink sm:py-20">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <h2 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">Free with a JOVAN store</h2>
          <p className="mt-4 max-w-2xl text-lg leading-relaxed">Everything on the slip above, for ₦0 instead of ₦50,000 a year. It stays free for as long as your store is connected, and it covers the sales you make outside JOVAN as well.</p>
          <ol className="mt-8 grid gap-x-12 gap-y-6 md:grid-cols-3">
            {STEPS.map(([title, text], i) => <li key={title} className="border-t-2 border-slip-ink pt-4"><h3 className="text-xl font-semibold"><span className="tnum">{i + 1}.</span> {title}</h3><p className="mt-2 text-lg leading-relaxed">{text}</p></li>)}
          </ol>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
            <JovanLink className="inline-flex min-h-[52px] items-center rounded-xl bg-slip-ink px-6 font-semibold text-white">Open your store on JOVAN</JovanLink>
            <Link href="/signup" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-[6px]">I have a store, create my BizLedger account</Link>
          </div>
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
