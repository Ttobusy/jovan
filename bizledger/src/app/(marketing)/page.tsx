import type { Metadata } from "next";
import { BotScene } from "@/components/marketing/bot-scene";
import { ClosingScene } from "@/components/marketing/closing-scene";
import { ConnectScene } from "@/components/marketing/connect-scene";
import { DayScene } from "@/components/marketing/day-scene";
import { JovanLink } from "@/components/marketing/jovan-link";
import { PriceSlip } from "@/components/marketing/price-slip";
import { FreeScene } from "@/components/marketing/free-scene";
import { BooksScene, HeroScene } from "@/components/marketing/sale-scene";
import { TrustScene } from "@/components/marketing/trust-scene";
import { pageMeta } from "@/lib/seo";
import Link from "next/link";

const meta = pageMeta(
  "Write the sale once",
  "Bookkeeping for shops, salons, restaurants and pharmacies. Record a sale and your stock, cash, profit and debts follow, with a task bot you name yourself. Free when you connect a JOVAN store.",
  "/",
);
export const metadata: Metadata = { ...meta, title: { absolute: "BizLedger | Write the sale once" } };

export default function LandingPage() {
  return (
    <>
      <HeroScene />
      <FreeScene />
      <BooksScene />
      <BotScene />
      <DayScene />
      <ConnectScene />
      <TrustScene />
      <section id="price" className="scroll-mt-16 overflow-hidden bg-slip-pink py-20 text-slip-ink sm:py-28">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 sm:px-8 lg:grid-cols-2">
          <div>
            <h2 className="max-w-[12ch] font-display text-[clamp(2.3rem,5.2vw,4.6rem)] font-bold leading-[0.98] tracking-[-0.03em]">One price, or free with JOVAN</h2>
            <p className="mt-5 max-w-md text-lg leading-relaxed">Payroll, the task bot, reports and website orders are all included. There is no bigger plan to be pushed towards.</p>
            <p className="mt-4 max-w-md text-lg leading-relaxed">With a JOVAN store connected you pay ₦0 for all of it, and your paid orders are written up for you. <a href="#free" className="font-semibold underline underline-offset-4">See why it is free</a></p>
            <JovanLink className="mt-6 flex min-h-[52px] w-fit items-center rounded-xl bg-slip-ink px-6 font-semibold text-white">Open your store on JOVAN</JovanLink>
            <Link href="/pricing" className="mt-5 inline-flex min-h-11 items-center text-lg font-semibold underline underline-offset-[6px]">See everything that is included</Link>
          </div>
          <div className="flex justify-center"><PriceSlip /></div>
        </div>
      </section>
      <ClosingScene />
    </>
  );
}
