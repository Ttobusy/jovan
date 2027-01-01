"use client";

import { useState } from "react";

const ROLES = ["Owner", "Manager", "Sales staff"] as const;
// 2 = owner only, 1 = owner and manager, 0 = everyone. Same rules as src/lib/permissions.ts.
const ROWS: Array<[string, string, 0 | 1 | 2]> = [
  ["Price of palm oil 5L", "₦6,250", 0],
  ["Left in stock", "10", 0],
  ["What it cost you", "₦4,500", 1],
  ["Profit today", "₦42,700", 1],
  ["Rent and fuel", "₦63,500", 1],
  ["Ada's salary", "₦80,000", 2],
];
const FACTS = [
  ["It can't touch your money", "BizLedger has no access to your bank. It records what happened. You do the paying and the sending."],
  ["Mistakes are crossed out, never erased", "A cancelled sale stays in the book marked void, and the stock goes back. Changes are logged with who made them."],
  ["Your books are yours", "Download everything whenever you like. Each business is walled off inside the database itself, beneath the screens."],
];

export function TrustScene() {
  const [role, setRole] = useState<(typeof ROLES)[number]>("Owner");
  const level = role === "Owner" ? 2 : role === "Manager" ? 1 : 0;
  return (
    <section id="trust" className="scroll-mt-16 bg-surface py-20 sm:py-28">
      <div className="mx-auto grid max-w-7xl gap-14 px-5 sm:px-8 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
        <div>
          <h2 className="font-display text-[clamp(2.3rem,5.2vw,4.6rem)] font-bold leading-[0.98] tracking-[-0.03em]">Who gets to see what</h2>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-muted">Hand the phone to someone else. This is the same page for each person in the shop.</p>
          <div role="group" aria-label="Who is looking" className="mt-7 flex max-w-md rounded-xl border border-border-strong p-1">
            {ROLES.map((r) => (
              <button key={r} type="button" aria-pressed={role === r} onClick={() => setRole(r)} className={`h-12 flex-1 rounded-lg text-[15px] font-semibold transition-colors ${role === r ? "bg-field text-white" : "text-muted hover:text-ink"}`}>{r}</button>
            ))}
          </div>
          <dl className="mt-6 max-w-md space-y-3 tnum text-[15px]" aria-live="polite">
            {ROWS.map(([label, value, need]) => {
              const seen = level >= need;
              return (
                <div key={label} className="leader min-h-7">
                  <dt>{label}</dt><i aria-hidden />
                  <dd className="relative font-medium">
                    <span className={seen ? "" : "invisible"} aria-hidden={!seen}>{value}</span>
                    <span aria-hidden className={`absolute -inset-x-1 inset-y-0 origin-left bg-ink transition-transform duration-300 ${seen ? "scale-x-0" : "scale-x-100"}`} />
                    {!seen && <span className="sr-only">hidden</span>}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
        <ul className="self-end divide-y divide-border-strong/60 border-y border-border-strong/60">
          {FACTS.map(([t, x]) => <li key={t} className="py-7"><h3 className="font-display text-2xl font-semibold tracking-tight">{t}</h3><p className="mt-2 max-w-xl text-lg leading-relaxed text-muted">{x}</p></li>)}
        </ul>
      </div>
    </section>
  );
}
