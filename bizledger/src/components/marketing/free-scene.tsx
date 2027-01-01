"use client";

import Link from "next/link";
import { useRef } from "react";
import { JOVAN_URL, PLANS } from "@/lib/plans";
import { JovanLink } from "./jovan-link";
import { gsap, useScene } from "./use-scene";

const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;
const YEAR = PLANS.find((p) => p.code === "yearly")!.naira;

/* One JOVAN order: 2 bags at 7,500 = 15,000. JOVAN's rate for bags is 12%, so 1,800.
   Cost 2 x 4,000 = 8,000. Profit 15,000 - 1,800 - 8,000 = 5,200. */
const BOOKS = [
  ["Sale", "+15,000"],
  ["What the bags cost you", "−8,000"],
  ["JOVAN’s 12% share", "−1,800"],
  ["Ankara bags left", "10 → 8"],
];

const REASONS = [
  ["You confirm an order once", "Confirm the payment on JOVAN and the sale is already in your books here, with the stock and the commission."],
  ["Your products are entered once", "What you list on JOVAN appears in BizLedger with the same name, photo, price and stock. A price change follows by itself."],
  ["You run the store from here", "Orders, discounts, customers, payments and your storefront all open inside BizLedger."],
  ["It covers the shop outside JOVAN too", "Walk-in sales, expenses, staff pay and customers who owe you are all included, and JOVAN takes nothing from those sales."],
];

export function FreeScene() {
  const ref = useRef<HTMLElement>(null);
  const play = (root: HTMLElement) => {
    const q = gsap.utils.selector(root);
    gsap.from(q(".strike"), { scaleX: 0, transformOrigin: "left", duration: 0.5, ease: "power2.inOut", scrollTrigger: { trigger: q(".bill"), start: "top 70%" } });
    gsap.from(q(".zero"), { scale: 0.6, autoAlpha: 0, transformOrigin: "left bottom", duration: 0.45, delay: 0.4, ease: "back.out(2)", scrollTrigger: { trigger: q(".bill"), start: "top 70%" } });
    gsap
      .timeline({ scrollTrigger: { trigger: q(".order"), start: "top 80%", end: "bottom 45%", scrub: 0.4 } })
      .from(q(".order"), { y: -28, rotation: -5, duration: 0.6 })
      .from(q(".entry"), { clipPath: "inset(0 100% 0 0)", duration: 0.5, stagger: 0.45, ease: "none" }, 0.4);
  };
  useScene(ref, play, play);

  return (
    <section ref={ref} id="free" className="scroll-mt-16 overflow-hidden bg-slip-mint text-slip-ink">
      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20 lg:py-24">
        <div className="grid items-center gap-x-16 gap-y-10 lg:grid-cols-[1.25fr_1fr]">
          <div>
            <h2 className="max-w-[13ch] font-display text-[clamp(2.5rem,6.4vw,5.6rem)] font-bold leading-[0.96] tracking-[-0.035em]">Sell on JOVAN and BizLedger is free.</h2>
            <p className="mt-5 max-w-xl text-lg leading-relaxed sm:text-xl sm:leading-relaxed">
              JOVAN is a Nigerian marketplace where you open your own online store at no cost. Connect that store and you get all of BizLedger with no bill, for as long as it stays connected.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2">
              <JovanLink className="inline-flex min-h-[52px] items-center rounded-xl bg-slip-ink px-6 font-semibold text-white">Open my free store</JovanLink>
              <a href={`${JOVAN_URL}/vendor-dashboard.html?demo=1`} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-[6px]">Look around a sample store<span className="sr-only"> (opens in a new tab)</span></a>
            </div>
            <p className="mt-2"><Link href="/signup" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-[6px]">I already sell on JOVAN</Link></p>
          </div>

          <div className="bill slip w-full max-w-md justify-self-center px-6 pt-6 sm:px-8 lg:rotate-1">
            <p className="font-semibold">BizLedger for a year</p>
            <p className="mt-4 text-[15px]">On its own</p>
            <p className="relative w-fit font-display text-4xl font-bold tracking-[-0.03em]"><s className="no-underline">{naira(YEAR)}</s><i aria-hidden className="strike absolute inset-x-[-6px] top-1/2 h-1 bg-slip-ink" /></p>
            <p className="mt-4 text-[15px]">With your JOVAN store connected</p>
            <p className="zero w-fit font-display text-[clamp(5rem,11vw,7.5rem)] font-bold leading-[0.95] tracking-[-0.04em]">₦0</p>
            <div className="mb-2 mt-5 space-y-2 text-[15px]">
              <p className="leader">Opening the JOVAN store<i aria-hidden />₦0</p>
              <p className="leader">JOVAN monthly fee<i aria-hidden />₦0</p>
              <p className="leader">Adding your staff<i aria-hidden />₦0</p>
            </div>
          </div>
        </div>

        <div className="mt-16 grid gap-x-16 gap-y-12 border-t-2 border-slip-ink pt-10 lg:mt-20 lg:grid-cols-2 lg:pt-14">
          <div>
            <h3 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">One order, already written up</h3>
            <div className="mx-auto mt-8 max-w-md lg:mx-0">
              <div className="order slip relative w-[82%] -rotate-1 !bg-slip-blue px-5 pt-4 text-[15px] tnum">
                <p className="font-semibold">Paid on JOVAN</p>
                <div className="mt-2 space-y-1.5">
                  <p className="leader">2 Ankara bags<i aria-hidden />15,000</p>
                  <p className="leader">Confirmed by you<i aria-hidden />once</p>
                </div>
              </div>
              <div className="slip -mt-4 ml-auto w-[92%] bg-paper px-5 pt-9 text-[15px] tnum sm:px-6">
                <p className="font-semibold">In BizLedger, without typing</p>
                <div className="mt-3 space-y-2">
                  {BOOKS.map(([a, b]) => <p key={a} className="entry leader">{a}<i aria-hidden />{b}</p>)}
                </div>
                <p className="entry leader mb-2 mt-3 border-t border-slip-ink/40 pt-3 text-lg font-bold">You made<i aria-hidden />₦5,200</p>
              </div>
              <p className="mt-3 text-[15px]">An example. You enter what a product cost you once.</p>
            </div>
          </div>
          <dl className="lg:pt-1">
            {REASONS.map(([t, d]) => <div key={t} className="border-b border-slip-ink/35 py-5 first:pt-0"><dt className="text-xl font-semibold">{t}</dt><dd className="mt-1.5 text-lg leading-relaxed">{d}</dd></div>)}
          </dl>
        </div>

        <p className="mt-10 max-w-3xl text-lg leading-relaxed"><strong className="font-semibold">What JOVAN earns:</strong> a commission when you sell there, from 7% to 20% depending on what you sell. In a month with no JOVAN sales you pay nothing at all. <Link href="/pricing#jovan" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-[6px]">How to connect, in three steps</Link></p>
      </div>
    </section>
  );
}
