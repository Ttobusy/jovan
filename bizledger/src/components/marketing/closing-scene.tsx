"use client";

import Link from "next/link";
import { useRef } from "react";
import { gsap, useScene } from "./use-scene";

const SHEETS = ["bg-slip-blue", "bg-paper", "bg-slip-pink", "bg-slip-mint", "bg-paper", "bg-slip-blue", "bg-paper"];
const TILT = [-9, 6, -4, 11, -7, 3, -2];

/** The end of the day: every slip on the spike. */
export function ClosingScene() {
  const ref = useRef<HTMLElement>(null);
  const drop = (root: HTMLElement) => {
    const q = gsap.utils.selector(root);
    gsap.from(q(".sheet"), { y: -420, autoAlpha: 0, rotation: (i) => TILT[i] * 5, stagger: 0.35, duration: 0.9, ease: "power2.in", scrollTrigger: { trigger: root, start: "top 60%", end: "bottom bottom", scrub: 0.5 } });
  };
  useScene(ref, drop, drop);
  return (
    <section ref={ref} className="overflow-hidden bg-field text-white">
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-20 sm:px-8 lg:grid-cols-[1.3fr_1fr] lg:py-28">
        <div>
          <h2 className="max-w-[13ch] font-display text-[clamp(2.6rem,6.6vw,6rem)] font-bold leading-[0.96] tracking-[-0.035em]">Bring yesterday&apos;s sales and see.</h2>
          <p className="mt-6 max-w-lg text-xl leading-relaxed text-white/90">Type them in tonight. By the last one you will know what you made, who owes you and what to buy.</p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Link href="/signup" className="inline-flex min-h-[52px] items-center rounded-xl bg-paper px-6 font-semibold text-slip-ink hover:bg-slip-mint">Put my business on it</Link>
            <Link href="/demo" className="inline-flex min-h-11 items-center font-semibold underline decoration-white/50 underline-offset-[6px] hover:decoration-white">Look around the demo first</Link>
          </div>
        </div>
        <div className="relative mx-auto h-[360px] w-[280px]" aria-hidden>
          <div className="absolute bottom-0 left-1/2 h-4 w-40 -translate-x-1/2 rounded-sm bg-[#0a1712]" />
          {SHEETS.map((c, i) => (
            <div key={i} className={`sheet absolute left-1/2 -ml-[105px] h-[74px] w-[210px] border-b border-black/20 ${c}`} style={{ bottom: 16 + i * 34, transform: `rotate(${TILT[i]}deg)` }}>
              <div className="mx-4 mt-4 h-1 w-24 bg-slip-ink/50" /><div className="mx-4 mt-2.5 h-1 w-36 bg-slip-ink/25" /><div className="mx-4 mt-2.5 h-1 w-28 bg-slip-ink/25" />
            </div>
          ))}
          <div className="absolute bottom-3 left-1/2 h-[330px] w-1 -translate-x-1/2 bg-[#d6ded9]" style={{ clipPath: "polygon(50% 0, 100% 10%, 100% 100%, 0 100%, 0 10%)" }} />
        </div>
      </div>
    </section>
  );
}
