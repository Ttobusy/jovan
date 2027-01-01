"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { BotMark } from "./bot-mark";

const STEPS = [
  { at: "numbers", title: "Your numbers", text: "Sales, profit and cash for the dates you pick above. They update the moment you save a sale or an expense." },
  { at: "brief", title: "What needs you today", text: "I check payroll, repeating bills, late payers and stock. Tap a button and I draft the task." },
  { at: "sell", title: "Record a sale", text: "Pick the products and how they paid. Stock, cash, profit and any balance owed are updated together." },
  { at: "more", title: "Everything else", text: "Expenses, debts, payroll, reports, and Connect, where you bring in your old records or link your website." },
  { at: "bot", title: "And this is me", text: "Tell me what happened in plain words. I write the slip, you approve it. Let's try one." },
];

interface Box { top: number; left: number; width: number; height: number }

function find(at: string): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(`[data-tour="${at}"]`)].find((el) => el.offsetWidth > 0 && el.offsetHeight > 0) ?? null;
}

/** A walk round the real screen, led by the bot. Skippable at every step. */
export function Tour({ name, onEnd }: { name: string; onEnd: (finished: boolean) => void }) {
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [card, setCard] = useState({ top: 0, left: 0 });
  const panel = useRef<HTMLDivElement>(null);
  const step = STEPS[index];

  const go = useCallback(
    (delta: number) => {
      let i = index + delta;
      while (STEPS[i] && !find(STEPS[i].at)) i += delta;
      if (i < 0) return;
      if (i >= STEPS.length) onEnd(true);
      else setIndex(i);
    },
    [index, onEnd],
  );

  useLayoutEffect(() => {
    const el = find(step.at);
    if (!el) {
      // Still streaming in, or not available to this person.
      const t = window.setTimeout(() => (find(step.at) ? setIndex((i) => i) : go(1)), 1200);
      return () => clearTimeout(t);
    }
    const fixed = getComputedStyle(el).position === "fixed" || el.closest("nav,aside");
    if (!fixed) el.scrollIntoView({ block: "center", behavior: "instant" });
    const place = () => {
      const r = el.getBoundingClientRect();
      const pad = 8;
      const top = Math.max(r.top - pad, 4);
      const b = { top, left: Math.max(r.left - pad, 4), width: Math.min(r.width + pad * 2, innerWidth - 8), height: Math.min(r.bottom + pad, innerHeight - 4) - top };
      setBox(b);
      const w = panel.current?.offsetWidth ?? 340;
      const h = panel.current?.offsetHeight ?? 220;
      const beside = b.width < 320 && b.left + b.width + w + 24 < innerWidth && b.height > h;
      const below = b.top + b.height + h + 24 < innerHeight;
      const clamp = (v: number, max: number) => Math.min(Math.max(v, 12), Math.max(max, 12));
      setCard(
        beside
          ? { top: clamp(b.top, innerHeight - h - 12), left: b.left + b.width + 14 }
          : { top: clamp(below ? b.top + b.height + 14 : b.top - h - 14, innerHeight - h - 12), left: clamp(b.left, innerWidth - w - 12) },
      );
    };
    place();
    addEventListener("scroll", place, { passive: true });
    addEventListener("resize", place);
    return () => {
      removeEventListener("scroll", place);
      removeEventListener("resize", place);
    };
  }, [step.at, go]);

  useEffect(() => {
    panel.current?.focus();
  }, [index, box === null]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onEnd(false);
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [go, onEnd]);

  return (
    <div className="no-print fixed inset-0 z-[60]">
      {box && (
        <div
          aria-hidden
          className="absolute rounded-xl ring-2 ring-slip-mint transition-all duration-300 ease-out"
          style={{ ...box, boxShadow: "0 0 0 9999px rgb(6 22 16 / .74)" }}
        />
      )}
      <div
        ref={panel}
        role="dialog"
        aria-label={`Tour: ${step.title}`}
        tabIndex={-1}
        className="slip absolute w-[min(21rem,calc(100vw-24px))] px-5 pt-5 outline-none transition-[top,left] duration-300 ease-out"
        style={{ ...card, visibility: box ? "visible" : "hidden" }}
      >
        <div className="flex items-center gap-3">
          <BotMark name={name} />
          <p className="font-display text-lg font-semibold">{step.title}</p>
        </div>
        <p className="mt-3 text-[15px] leading-relaxed">{step.text}</p>
        <div className="mt-4 flex items-center gap-2 pb-2">
          <button type="button" onClick={() => onEnd(false)} className="h-11 rounded-xl px-2 text-sm font-semibold text-[#4c6157] hover:underline">Skip</button>
          <span className="ml-auto text-sm text-[#4c6157]">{index + 1} of {STEPS.length}</span>
          {index > 0 && <button type="button" onClick={() => go(-1)} className="h-11 rounded-xl border border-[#a9b8b0] px-3.5 text-sm font-semibold">Back</button>}
          <button type="button" onClick={() => go(1)} className="h-11 rounded-xl bg-field px-4 text-sm font-semibold text-white">{index === STEPS.length - 1 ? "Try it" : "Next"}</button>
        </div>
      </div>
    </div>
  );
}
