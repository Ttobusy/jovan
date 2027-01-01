"use client";

import Link from "next/link";
import { useRef, type ReactNode } from "react";
import { TRIAL_DAYS } from "@/lib/plans";
import { gsap, useScene } from "./use-scene";

/* One sale, worked through once and used everywhere on this page:
   2 x palm oil at 6,250 = 12,500. Cost 2 x 4,500 = 9,000. Profit 3,500.
   Paid 8,000, so 4,500 is owed. Stock 12 - 2 = 10. */
const COPIES = [
  { key: "owed", color: "bg-[#fbf3dd]", name: "Owed", big: "₦4,500", lines: [["Mama Tolu", ""], ["Total", "12,500"], ["Paid", "8,000"]], note: "Reminder ready to send" },
  { key: "profit", color: "bg-slip-mint", name: "Profit", big: "+₦3,500", lines: [["Sold for", "12,500"], ["Cost you", "9,000"]], note: "Before running costs" },
  { key: "cash", color: "bg-slip-blue", name: "Cash", big: "+₦8,000", lines: [["By transfer", "8,000"]], note: "Only money that came in" },
  { key: "stock", color: "bg-slip-pink", name: "Stock", big: "12 → 10", lines: [["Palm oil 5L", "−2"]], note: "Warns you at 4" },
];

/** The first screen. It stops short of the bottom, so the free offer below is already in view. */
export function HeroScene() {
  const ref = useRef<HTMLElement>(null);
  const print = (root: HTMLElement) => {
    gsap.from(gsap.utils.selector(root)(".print"), { clipPath: "inset(0 0 100% 0)", y: -36, duration: 1.3, ease: "steps(14)" });
  };
  useScene(ref, print, print);
  return (
    <section ref={ref} className="overflow-hidden bg-field text-white">
      <div className="mx-auto grid max-w-7xl gap-x-10 px-5 pt-8 sm:px-8 md:grid-cols-[1.35fr_1fr] md:items-center md:py-16 lg:min-h-[calc(100svh-13.5rem)]">
        <div>
          <h1 className="max-w-[11ch] font-display text-[clamp(2.9rem,8.2vw,7.4rem)] font-bold leading-[0.94] tracking-[-0.035em]">Write the sale once.</h1>
          <p className="mt-5 max-w-[30rem] text-[17px] leading-relaxed text-white/90 sm:text-xl sm:leading-relaxed">
            Stock, cash, profit and what customers owe you follow from it. A task bot you name yourself writes up the rest, and you approve it.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link href="/demo" className="inline-flex h-13 min-h-[52px] items-center rounded-xl bg-paper px-6 text-base font-semibold text-slip-ink transition-colors hover:bg-slip-mint">Try the live demo</Link>
            <Link href="/signup" className="inline-flex min-h-11 items-center font-semibold underline decoration-white/50 underline-offset-[6px] hover:decoration-white">Free for {TRIAL_DAYS} days</Link>
          </div>
        </div>
        <div className="relative mx-auto mt-9 h-[128px] w-[270px] md:mt-0 md:h-[290px] md:w-full md:max-w-[340px] md:rotate-[4deg]">
          {["bg-[#fbf3dd]", "bg-slip-mint", "bg-slip-blue", "bg-slip-pink"].map((c, i) => <div key={c} aria-hidden className={`slip absolute inset-x-0 top-0 h-[250px] md:h-[280px] ${c}`} style={{ transform: `translate(${(4 - i) * 5}px, ${(4 - i) * 5}px)` }} />)}
          <div className="slip absolute inset-x-0 top-0 h-[250px] px-6 pt-5 text-[15px] tnum md:h-[280px]"><SaleCopy /></div>
        </div>
      </div>
    </section>
  );
}

/** The same sale, scrolled: its carbon copies come apart into the other four books. */
export function BooksScene() {
  const ref = useRef<HTMLElement>(null);

  useScene(
    ref,
    (root) => {
      const q = gsap.utils.selector(root);
      const copies = q(".copy");
      const gap = () => Math.min(innerWidth * 0.187, 286);
      gsap.set(copies, { x: (i) => (4 - i) * 5, y: (i) => (4 - i) * 5, rotation: 0 });
      gsap.set(q(".rig"), { x: 0, y: () => innerHeight * 0.1, rotationX: 56, rotation: -34, scale: 1.12 });

      const tl = gsap.timeline({ defaults: { ease: "power2.inOut" }, scrollTrigger: { trigger: root, start: "top top+=64", end: "bottom bottom", scrub: 0.6, invalidateOnRefresh: true } });
      tl.to(q(".sale"), { z: 210, duration: 1 }, 0.1)
        .to(copies, { z: (i) => (i - 1) * 70, x: 0, y: 0, duration: 1 }, 0.1)
        .to(q(".rig"), { rotationX: 0, rotation: 0, scale: 1, y: () => innerHeight * 0.07, duration: 1.3 }, 1.3)
        .to(q(".sale"), { x: () => -2 * gap(), z: 0, rotation: -2, duration: 1.3 }, 1.3)
        .to(copies, { x: (i) => (2 - i) * gap(), y: (i) => [10, -12, 14, -6][i], rotation: (i) => [2, -1.5, 1.2, -1][i], z: 0, duration: 1.3, stagger: { each: 0.06, from: "end" } }, 1.3)
        .from(q(".big"), { scale: 0.7, autoAlpha: 0.2, duration: 0.4, stagger: { each: 0.1, from: "end" }, ease: "back.out(2)" }, 2.3)
        .to({}, { duration: 0.8 });
    },
    (root) => {
      const q = gsap.utils.selector(root);
      const copies = q(".copy");
      const fit = () => Math.min(1, (innerHeight - 64 - 130) / 560);
      const step = 82;
      gsap.set(copies, { x: (i) => (4 - i) * 4, y: (i) => (4 - i) * 4, rotation: 0 });
      gsap.set(q(".rig"), { y: () => innerHeight * 0.27, rotation: 3 });
      gsap
        .timeline({ defaults: { ease: "power2.inOut" }, scrollTrigger: { trigger: root, start: "top top+=64", end: "bottom bottom", scrub: 0.4, invalidateOnRefresh: true } })
        .to(q(".rig"), { y: () => 60 + step * 2 * fit(), rotation: 0, scale: fit, duration: 0.8 }, 0)
        .to(copies, { x: 0, y: (i) => -(4 - i) * step, rotation: (i) => [1, -1, 0.8, -0.6][i], duration: 1.4, stagger: { each: 0.18, from: "start" } }, 0.5)
        .to({}, { duration: 0.6 });
    },
  );

  return (
    <section ref={ref} className="relative bg-field text-white motion-safe:h-[260vh] lg:motion-safe:h-[350vh]">
      <div className="overflow-hidden motion-safe:sticky motion-safe:top-16 motion-safe:h-[calc(100svh-4rem)] motion-reduce:px-4 motion-reduce:py-16 sm:motion-reduce:px-6">
        <div className="books-copy pointer-events-none z-10 px-5 text-center motion-safe:absolute motion-safe:inset-x-0 motion-safe:top-6 lg:motion-safe:top-[7vh] motion-reduce:mt-20">
          <h2 className="font-display text-[clamp(2rem,5vw,4.2rem)] font-bold leading-none tracking-[-0.03em]">One sale, four more books.</h2>
          <p className="mx-auto mt-3 hidden max-w-xl text-lg text-white/90 sm:block">Like the carbon sheets in a receipt book. Press once, and every copy carries the right figure.</p>
        </div>

        <div className="motion-safe:absolute motion-safe:inset-0 motion-safe:[perspective:1700px]">
          <div className="rig motion-safe:absolute motion-safe:left-1/2 motion-safe:top-1/2 motion-safe:[transform-style:preserve-3d] motion-reduce:mx-auto motion-reduce:mt-10 motion-reduce:flex motion-reduce:max-w-6xl motion-reduce:flex-wrap motion-reduce:justify-center motion-reduce:gap-5">
            {COPIES.map((c) => (
              <Paper key={c.key} className={`copy ${c.color}`}>
                <p className="font-sans text-[15px] font-semibold">{c.name}</p>
                <p className="big origin-left font-display text-[26px] font-bold leading-tight tracking-tight">{c.big}</p>
                <div className="mt-5 space-y-1.5">{c.lines.map(([a, b]) => <p key={a} className="leader">{a}{b && <><i aria-hidden />{b}</>}</p>)}</div>
                <p className="mt-4 font-sans text-[13px]">{c.note}</p>
              </Paper>
            ))}
            <Paper className="sale">
              <SaleCopy />
            </Paper>
          </div>
        </div>
      </div>
    </section>
  );
}

function SaleCopy() {
  return (
    <div className="print">
      <p className="font-sans text-[15px] font-semibold">Sale</p>
      <p className="font-display text-[26px] font-bold leading-tight tracking-tight">₦12,500</p>
      <div className="mt-5 space-y-1.5">
        <p className="leader">2 Palm oil 5L<i aria-hidden />12,500</p>
        <p className="leader">Paid<i aria-hidden />8,000</p>
        <p className="leader">Balance<i aria-hidden />4,500</p>
      </div>
      <p className="mt-4 font-sans text-[13px]">Mama Tolu, INV-1042</p>
    </div>
  );
}

function Paper({ className, children }: { className: string; children: ReactNode }) {
  return (
    <div className={`slip w-[250px] px-5 pt-4 tnum text-[13px] will-change-transform motion-safe:absolute motion-safe:-ml-[125px] motion-safe:-mt-[115px] motion-safe:h-[232px] lg:w-[clamp(178px,17.6vw,266px)] lg:px-4 xl:px-5 lg:motion-safe:-ml-[clamp(89px,8.8vw,133px)] ${className}`}>
      {children}
    </div>
  );
}
