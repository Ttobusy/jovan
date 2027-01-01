import Link from "next/link";
import { COMPANY } from "@/content/company";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta("About", "What BizLedger does, how it works out your profit, what its AI can and cannot do, and where your records are kept.", "/about");

const SUM = [
  ["Sales, without tax", "184,500", "Every completed sale. Voided ones are left out."],
  ["Cost of those goods", "−123,300", "What you paid for the items you sold, at the price when you sold them."],
  ["Gross profit", "61,200", ""],
  ["Running costs", "−18,500", "Fuel, rent, salaries and anything else you spent."],
  ["Net profit", "42,700", ""],
];
const PLACES = [
  ["Supabase", "Stores your account and records in a Postgres database. The database itself checks, on every request, that you belong to the business you are asking about."],
  ["Vercel", "Serves the website and the app to your phone."],
  ["Anthropic", "Runs the AI behind the task bot. When you send it a message, that message and the figures needed to answer it are sent there. If you never use the bot, nothing is."],
];
const NOT_YET = [
  "Work out PAYE, pension, NHF or VAT returns. You can enter deductions your accountant gives you.",
  "Send money. Salaries and suppliers are paid from your own bank.",
  "Read your bank account live. You bring in the statement file.",
  "Record sales without a connection. Write them down and enter them when you are back online.",
];

export default function AboutPage() {
  const signed = COMPANY.founder || COMPANY.why;
  return (
    <>
      <section className="bg-field text-white">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
          <h1 className="max-w-[17ch] font-display text-[clamp(2.7rem,6.8vw,6rem)] font-bold leading-[0.96] tracking-[-0.035em]">A receipt book that does its own sums</h1>
          <p className="mt-8 max-w-2xl text-xl leading-relaxed text-white/90">
            Plenty of good businesses in Nigeria run on a paper receipt book and the owner&apos;s memory. Sales get written down. What the goods cost, who still owes and what was spent on fuel often don&apos;t, so nobody can say what the month made. BizLedger keeps the receipt book and does the rest of the arithmetic.
          </p>
          {signed && <p className="mt-6 max-w-2xl text-xl leading-relaxed">{COMPANY.why} {COMPANY.founder && <span className="block pt-2 font-semibold">{[COMPANY.founder, COMPANY.city].filter(Boolean).join(", ")}</span>}</p>}
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[1fr_1.2fr] lg:gap-20">
        <div>
          <h2 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">How we get to your profit</h2>
          <p className="mt-5 text-lg leading-relaxed text-muted">You should be able to check any number with a pen. This is the whole method, with an example day.</p>
          <p className="mt-4 text-lg leading-relaxed text-muted">Cash is counted separately. Buying stock takes cash out today but only affects profit when the goods are sold. A sale on credit counts as profit now and as cash when the customer pays.</p>
        </div>
        <div className="slip px-6 pt-7 tnum sm:px-10 sm:text-lg">
          {SUM.map(([a, b, c]) => {
            const total = /profit/i.test(a);
            return <div key={a} className={total ? "border-t-2 border-slip-ink py-3 font-medium" : "py-3"}><p className="leader">{a}<i aria-hidden />{b}</p>{c && <p className="mt-1 font-sans text-[15px] text-[#4c6157]">{c}</p>}</div>;
          })}
        </div>
      </section>

      <section className="bg-slip-mint py-20 text-slip-ink">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <h2 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">What the task bot is allowed to do</h2>
          <div className="mt-8 grid gap-10 text-lg leading-relaxed lg:grid-cols-2 lg:gap-20">
            <p>It reads your records using your own permissions, so a cashier&apos;s bot can&apos;t see profit. It drafts sales, expenses, stock, debts, payroll, team changes and settings. Each draft shows the exact amounts, and a person has to approve it before anything is saved. An approved draft runs once.</p>
            <p>It can&apos;t approve its own work, move money or send a message. AI can misread a sentence, so look at the slip before you approve, as you would with a new member of staff. Anything saved in error can be voided.</p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
        <h2 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">Where your records are kept</h2>
        <p className="mt-4 max-w-2xl text-lg text-muted">Three companies help run BizLedger. We do not sell your data to anyone.</p>
        <dl className="mt-8 border-t border-border-strong/60">
          {PLACES.map(([n, t]) => <div key={n} className="grid gap-2 border-b border-border-strong/60 py-6 sm:grid-cols-[14rem_1fr]"><dt className="font-display text-2xl font-semibold">{n}</dt><dd className="max-w-2xl text-lg leading-relaxed">{t}</dd></div>)}
        </dl>
      </section>

      <section className="bg-surface py-20">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 sm:px-8 lg:grid-cols-[1fr_1.4fr]">
          <h2 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">What it doesn&apos;t do</h2>
          <ul className="divide-y divide-border-strong/60 text-lg leading-relaxed">{NOT_YET.map((n) => <li key={n} className="py-4 first:pt-0">{n}</li>)}</ul>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
        <h2 className="max-w-[18ch] font-display text-4xl font-bold tracking-tight sm:text-5xl">Ask us, or try to break the demo</h2>
        <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3 text-lg">
          <Link href="/demo" className="inline-flex min-h-[52px] items-center rounded-xl bg-field px-6 font-semibold text-white hover:bg-field-700">Open the live demo</Link>
          {COMPANY.email && <a href={`mailto:${COMPANY.email}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-[6px]">{COMPANY.email}</a>}
          {COMPANY.phone && <a href={`tel:${COMPANY.phone.replace(/\D/g, "").replace(/^0/, "+234")}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-[6px]">{COMPANY.phone}</a>}
          {COMPANY.whatsapp && <a href={`https://wa.me/${COMPANY.whatsapp.replace(/\D/g, "")}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-[6px]">Chat on WhatsApp</a>}
        </div>
      </section>
    </>
  );
}
