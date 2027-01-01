"use client";

import Link from "next/link";
import { useState } from "react";
import { PLANS, TRIAL_DAYS } from "@/lib/plans";

const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;

export function PriceSlip() {
  const [yearly, setYearly] = useState(true);
  const month = PLANS.find((p) => p.code === "monthly")!;
  const year = PLANS.find((p) => p.code === "yearly")!;
  const plan = yearly ? year : month;
  return (
    <div className="slip w-full max-w-md rotate-1 px-6 pt-7 tnum text-[15px] sm:px-9">
      <div role="group" aria-label="How you pay" className="flex rounded-xl border border-[#a9b8b0] p-1 font-sans">
        {[["Yearly", true], ["Monthly", false]].map(([label, v]) => (
          <button key={label as string} type="button" aria-pressed={yearly === v} onClick={() => setYearly(v as boolean)} className={`h-11 flex-1 rounded-lg font-semibold ${yearly === v ? "bg-field text-white" : "text-[#4c6157]"}`}>{label}</button>
        ))}
      </div>
      <p className="mt-7 font-display text-6xl font-bold tracking-[-0.03em]">{naira(plan.naira)}</p>
      <p className="mt-1 font-sans text-base">{yearly ? "a year, for the whole business" : "a month, for the whole business"}</p>
      <div className="mt-6 space-y-2" aria-live="polite">
        <p className="leader">First {TRIAL_DAYS} days<i aria-hidden />₦0</p>
        <p className="leader">With a JOVAN store<i aria-hidden />₦0</p>
        <p className="leader">Everyone on your team<i aria-hidden />₦0</p>
        {yearly ? <p className="leader">You save<i aria-hidden />{naira(month.naira * 12 - year.naira)}</p> : <p className="leader">Cancel<i aria-hidden />any month</p>}
      </div>
      <Link href="/signup" className="mb-3 mt-7 flex min-h-[52px] items-center justify-center rounded-xl bg-field font-sans text-base font-semibold text-white transition-colors hover:bg-field-700">Start free, no card needed</Link>
    </div>
  );
}
