"use client";

import { useState, type ReactNode } from "react";
import type { BriefItem } from "@/lib/bot/brief";
import { BotMark } from "./bot-mark";
import { useBot } from "./bot-provider";

/** The bot's morning note: what needs a person today, each one tap from done. */
export function Brief({ items, children }: { items: BriefItem[]; children?: ReactNode }) {
  const bot = useBot();
  const [text, setText] = useState("");
  return (
    <section data-tour="brief" aria-label={`${bot.name}'s notes`} className="overflow-hidden rounded-2xl bg-field text-white">
      <div className="p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <BotMark name={bot.name} size={36} />
          <h2 className="font-display text-xl font-semibold">
            {items.length === 0 && !children ? "Nothing needs you right now" : "What needs you today"}
          </h2>
        </div>
        <ul className="mt-4 divide-y divide-white/15">
          {items.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <div className="min-w-[12rem] flex-1">
                <p className="font-semibold">{i.title}</p>
                <p className="text-sm text-white/80">{i.detail}</p>
              </div>
              <button type="button" onClick={() => bot.ask(i.ask)} className="h-11 shrink-0 rounded-xl bg-paper px-4 text-sm font-semibold text-slip-ink hover:bg-slip-mint">
                {i.action}
              </button>
            </li>
          ))}
          {children}
        </ul>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            bot.ask(text);
            setText("");
          }}
        >
          <label htmlFor="brief-ask" className="sr-only">Ask {bot.name}</label>
          <input id="brief-ask" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder={`Tell ${bot.name} what happened`} className="h-12 min-w-0 flex-1 rounded-xl border border-white/30 bg-field-800 px-3.5 text-base text-white placeholder:text-white/75 focus:outline-none focus:ring-2 focus:ring-slip-mint" />
          <button type="submit" className="h-12 rounded-xl bg-stamp px-5 text-sm font-semibold">Send</button>
        </form>
      </div>
    </section>
  );
}
