"use client";

import { useRef } from "react";
import { DEFAULT_BOT, useBotName } from "./bot-name";
import { gsap, ScrollTrigger, useScene } from "./use-scene";

export function DayScene() {
  const ref = useRef<HTMLElement>(null);
  const [name] = useBotName();
  const bot = name.trim() || DEFAULT_BOT;
  const day: Array<{ at: string; title: string; text: string; slip: string[][] }> = [
    { at: "8:05", title: "Open up", text: `${bot}'s note is waiting: payroll is due, and one customer is six days late.`, slip: [["Payroll, 2 people", "145,000"], ["Mama Tolu, late", "24,500"], ["Groundnut oil", "3 left"]] },
    { at: "10:40", title: "Make a sale", text: "Tap the products, take the money, send the receipt on WhatsApp.", slip: [["2 × Palm oil 5L", "12,500"], ["Paid", "8,000"], ["Balance", "4,500"]] },
    { at: "13:15", title: "Spend something", text: `Text ${bot} “fuel 18,500” from the filling station and approve the slip.`, slip: [["Generator fuel", "18,500"], ["Category", "Fuel"]] },
    { at: "16:30", title: "Ask for your money", text: "The reminders are already written. Each opens in your own WhatsApp, and you press send.", slip: [["Mama Tolu", "24,500"], ["Opens in", "WhatsApp"]] },
    { at: "18:00", title: "Pay your people", text: "Check each person's take-home, pay from your bank, then mark the month paid.", slip: [["Ada Obi", "90,000"], ["Bayo Ade", "65,000"], ["Total", "155,000"]] },
    { at: "20:45", title: "Lock up", text: "See what you sold, what it cost and what you kept. Export it as PDF or Excel when somebody asks.", slip: [["Sold", "184,500"], ["Cost of goods", "−123,300"], ["Fuel", "−18,500"], ["Left, before salaries", "42,700"]] },
  ];

  useScene(
    ref,
    (root) => {
      const q = gsap.utils.selector(root);
      const roll = q(".roll")[0];
      const travel = () => Math.max(roll.scrollWidth - innerWidth, 0);
      gsap.to(roll, { x: () => -travel(), ease: "none", scrollTrigger: { trigger: root, start: "top top+=64", end: "bottom bottom", scrub: 0.3, invalidateOnRefresh: true } });
    },
    (root) => {
      const q = gsap.utils.selector(root);
      ScrollTrigger.batch(q(".hour"), { start: "top 85%", once: true, onEnter: (els) => gsap.fromTo(els, { autoAlpha: 0, y: 26 }, { autoAlpha: 1, y: 0, duration: 0.5, stagger: 0.1 }) });
      gsap.set(q(".hour"), { autoAlpha: 0 });
    },
  );

  return (
    <section ref={ref} className="relative bg-slip-blue text-slip-ink lg:motion-safe:h-[360vh]">
      <div className="overflow-hidden py-20 lg:motion-safe:sticky lg:motion-safe:top-16 lg:motion-safe:flex lg:motion-safe:h-[calc(100svh-4rem)] lg:motion-safe:flex-col lg:motion-safe:justify-center lg:motion-safe:py-0">
        <h2 className="mx-auto w-full max-w-7xl px-5 font-display text-[clamp(2.3rem,5.2vw,4.6rem)] font-bold leading-none tracking-[-0.03em] sm:px-8">The last working day of the month</h2>
        <div className="roll mx-auto mt-10 max-w-xl px-5 sm:px-8 lg:mt-12 lg:max-w-none lg:px-0 lg:motion-safe:w-max lg:motion-safe:pl-[max(2rem,calc((100vw-80rem)/2+2rem))] lg:motion-safe:pr-[16vw]">
          <ol className="bg-paper lg:flex lg:border-y lg:border-slip-ink/15 lg:motion-reduce:flex-wrap">
            {day.map((h) => (
              <li key={h.at} className="hour border-b-2 border-dashed border-slip-ink/25 px-6 py-7 last:border-0 lg:w-[24rem] lg:border-b-0 lg:border-r-2 lg:px-8 lg:py-9">
                <p className="tnum text-lg">{h.at}</p>
                <h3 className="mt-1 font-display text-3xl font-semibold tracking-tight">{h.title}</h3>
                <p className="mt-3 text-[17px] leading-relaxed lg:min-h-[5.4rem]">{h.text}</p>
                <div className="mt-5 space-y-1.5 border-t border-slip-ink/25 pt-4 tnum text-sm lg:min-h-[8rem]">
                  {h.slip.map(([a, b]) => <p key={a} className="leader">{a}<i aria-hidden />{b}</p>)}
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm lg:pl-8">An invented shop, with example figures in naira.</p>
        </div>
      </div>
    </section>
  );
}
