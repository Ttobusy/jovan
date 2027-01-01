"use client";

import Link from "next/link";
import { useRef } from "react";
import { BotMark } from "@/components/bot/bot-mark";
import { DEFAULT_BOT, useBotName } from "./bot-name";
import { gsap, useScene } from "./use-scene";

const CAN = ["Record sales, expenses, payments and debts", "Add products, change prices, restock and correct counts", "Prepare payroll, with bonuses and deductions", "Draft WhatsApp reminders to people who owe you", "Undo a sale or expense entered by mistake", "Add your team and change your settings", "Answer “what did I make this month?”"];

export function BotScene() {
  const ref = useRef<HTMLElement>(null);
  const [name, setName] = useBotName();
  const shown = name.trim() || DEFAULT_BOT;

  useScene(
    ref,
    (root) => {
      const q = gsap.utils.selector(root);
      const tl = gsap.timeline({ scrollTrigger: { trigger: root, start: "top 35%", end: "bottom bottom", scrub: 0.5 } });
      tl.from(q(".say"), { autoAlpha: 0, x: 40, duration: 0.5 })
        .from(q(".draft"), { yPercent: -18, autoAlpha: 0, rotation: -3, duration: 0.8, stagger: 0.5 }, 0.6)
        .from(q(".seal"), { autoAlpha: 0, scale: 2.6, rotation: -28, duration: 0.35, ease: "power3.in", stagger: 0.6 }, 2)
        .to(q(".draft"), { y: 5, duration: 0.1, yoyo: true, repeat: 1, stagger: 0.6 }, 2.35)
        .to({}, { duration: 0.5 });
    },
    (root) => {
      const q = gsap.utils.selector(root);
      gsap.timeline({ scrollTrigger: { trigger: q(".desk"), start: "top 70%" } })
        .from(q(".say"), { autoAlpha: 0, x: 24, duration: 0.4 })
        .from(q(".draft"), { y: -18, autoAlpha: 0, duration: 0.45, stagger: 0.25 }, 0.5)
        .from(q(".seal"), { autoAlpha: 0, scale: 2.4, duration: 0.28, ease: "power3.in", stagger: 0.35 }, 1.4);
    },
  );

  return (
    <section ref={ref} id="bot" className="relative scroll-mt-16 bg-canvas lg:motion-safe:h-[230vh]">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-20 sm:px-8 lg:min-h-[calc(100svh-4rem)] lg:grid-cols-[1.05fr_1fr] lg:gap-20 lg:py-6 lg:motion-safe:sticky lg:motion-safe:top-16">
        <div>
          <h2 className="font-display text-[clamp(2.3rem,5.2vw,4.6rem)] font-bold leading-[0.98] tracking-[-0.03em]">It works for you, so you name it.</h2>
          <form className="mt-8 flex max-w-md lg:mt-6 items-end gap-4" onSubmit={(e) => { e.preventDefault(); location.assign("/demo"); }}>
            <BotMark name={shown} size={64} className="mb-0.5" />
            <div className="flex-1">
              <label htmlFor="hire" className="text-sm font-medium text-muted">Your bot&apos;s name</label>
              <input id="hire" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder={DEFAULT_BOT} autoComplete="off"
                className="mt-1 h-14 w-full border-0 border-b-2 border-ink bg-transparent font-display text-3xl font-semibold tracking-tight placeholder:text-faint/70 focus:border-accent focus:outline-none" />
            </div>
          </form>
          <p className="mt-7 max-w-lg text-lg lg:mt-5 leading-relaxed">Type to {shown} the way you would text a good manager. {shown} writes the slip with the amounts and names filled in. It is saved when you approve it, and never before.</p>
          <ul className="mt-6 max-w-lg divide-y lg:mt-4 divide-border-strong/60 border-y border-border-strong/60">
            {CAN.map((c) => <li key={c} className="py-2.5 lg:py-1.5">{c}</li>)}
          </ul>
          <Link href="/demo" className="mt-7 inline-flex lg:mt-5 min-h-[52px] items-center rounded-xl bg-field px-6 font-semibold text-white transition-colors hover:bg-field-700">Give {shown} a job in the demo</Link>
        </div>

        <div className="desk relative rounded-3xl bg-field p-5 text-white sm:p-8">
          <div className="flex items-center gap-3"><BotMark name={shown} size={36} /><p className="font-display text-xl font-semibold">{shown}</p></div>
          <p className="say ml-auto mt-6 w-fit max-w-[88%] rounded-xl bg-field-700 px-4 py-3 text-[17px]">Generator fuel 18,500. And give Ada a 10,000 bonus this month.</p>
          <div className="mt-6 space-y-5">
            <Draft title="Record an expense" rows={[["For", "Generator fuel"], ["Amount", "₦18,500"], ["Category", "Fuel"]]} />
            <Draft title="Change Ada's pay for December" rows={[["Base", "₦80,000"], ["Bonus", "₦10,000"], ["Take-home", "₦90,000"]]} />
          </div>
        </div>
      </div>
    </section>
  );
}

function Draft({ title, rows }: { title: string; rows: string[][] }) {
  return (
    <div className="draft slip relative px-5 pt-4 tnum text-sm">
      <p className="font-sans text-base font-semibold">{title}</p>
      <div className="mt-2.5 space-y-1 pb-16">{rows.map(([a, b]) => <p key={a} className="leader">{a}<i aria-hidden />{b}</p>)}</div>
      <span className="seal stamp absolute bottom-2.5 right-5 text-xl">Approved</span>
    </div>
  );
}
