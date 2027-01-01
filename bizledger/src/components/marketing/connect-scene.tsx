"use client";

import { useRef } from "react";
import { LogoArt } from "@/components/shell/logo";
import { gsap, useScene } from "./use-scene";

const WAYS = [
  { title: "Your old spreadsheet", time: "Minutes", text: "Choose an Excel or CSV file of products, customers, debts, staff or past sales. BizLedger matches the columns, shows you the rows and lists any it can't read before saving.", color: "bg-slip-blue" },
  { title: "Your bank statement", time: "Minutes", text: "Download it from your bank as Excel or CSV. Money out becomes expenses, and you check it first. BizLedger never asks for your bank login.", color: "bg-slip-mint" },
  { title: "Any website, till or app", time: "Set up once, by whoever runs it", text: "Shop, restaurant, hotel, school or salon: make a key and that system sends its sales, costs and products over. One sent twice is counted once.", color: "bg-slip-pink" },
  { title: "Your staff", time: "As soon as they sign up", text: "Everyone records from their own phone, under their own name, seeing only what their role allows.", color: "bg-paper" },
];

export function ConnectScene() {
  const ref = useRef<HTMLElement>(null);
  const lines = (root: HTMLElement) => {
    const q = gsap.utils.selector(root);
    const tl = gsap.timeline({ scrollTrigger: { trigger: q(".ways"), start: "top 75%", end: "bottom 75%", scrub: 0.5 } });
    tl.from(q(".way"), { x: -30, autoAlpha: 0, stagger: 0.35, duration: 0.5 })
      .fromTo(q(".wires"), { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: 1.5, ease: "none" }, 0.4)
      .from(q(".book"), { scale: 0.86, duration: 1.6, ease: "power2.out" }, 0.2);
  };
  useScene(ref, lines, (root) => {
    const q = gsap.utils.selector(root);
    gsap.from(q(".thread"), { scaleY: 0, transformOrigin: "top", ease: "none", scrollTrigger: { trigger: q(".ways"), start: "top 70%", end: "bottom 70%", scrub: 0.4 } });
  });

  return (
    <section ref={ref} id="connect" className="scroll-mt-16 bg-canvas py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <h2 className="max-w-[16ch] font-display text-[clamp(2.3rem,5.2vw,4.6rem)] font-bold leading-[0.98] tracking-[-0.03em]">How your company gets in</h2>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">Start with whichever you have. Most businesses only need the first one.</p>
        <div className="mt-12 grid items-center lg:grid-cols-[1.25fr_0.55fr_0.6fr]">
          <ol className="ways relative space-y-4 pl-6 lg:pl-0">
            <span className="thread absolute bottom-0 left-0 top-0 w-[3px] bg-stamp lg:hidden" aria-hidden />
            {WAYS.map((w) => (
              <li key={w.title} className={`way rounded-xl px-5 py-5 text-slip-ink lg:flex lg:min-h-[9.5rem] lg:flex-col lg:justify-center ${w.color}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4"><h3 className="font-display text-2xl font-semibold tracking-tight">{w.title}</h3><p className="tnum text-sm">{w.time}</p></div>
                <p className="mt-2 leading-relaxed">{w.text}</p>
              </li>
            ))}
          </ol>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="wires hidden h-full w-full lg:block" aria-hidden>
            {[12, 37.5, 62.5, 88].map((y) => <path key={y} d={`M0 ${y} C 55 ${y}, 45 50, 100 50`} fill="none" stroke="#D2352B" strokeWidth="3" vectorEffect="non-scaling-stroke" />)}
          </svg>
          <div className="book mt-6 flex items-center gap-4 rounded-2xl bg-field p-5 text-white lg:mt-0 lg:flex-col lg:p-10">
            <svg viewBox="6 4 52 56" className="w-16 lg:w-full lg:max-w-40" aria-hidden><LogoArt /></svg>
            <p className="font-display text-xl font-semibold lg:text-center">One set of books</p>
          </div>
        </div>
      </div>
    </section>
  );
}
