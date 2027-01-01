"use client";

import { useState } from "react";
import { formatMoney, formatMoneyCompact, formatWeekday } from "@/lib/format";

export interface TrendDay { date: string; sales: number; costs: number }

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 4, 5, 10].find((m) => m * p >= v) ?? 10) * p;
}

/** Sales beside running costs, day by day, on one scale. */
export function TrendChart({ days, currency }: { days: TrendDay[]; currency: string }) {
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = niceMax(Math.max(...days.map((d) => Math.max(d.sales, d.costs)), 0));
  const money = (n: number) => formatMoney(n, { currency, compactDecimals: true });
  const label = (d: string) => formatWeekday(`${d}T12:00:00Z`);
  const empty = days.every((d) => !d.sales && !d.costs);
  const day = active === null ? null : days[active];

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted">
        <span className="inline-flex items-center gap-2"><span className="size-3 rounded-sm bg-chart-1" aria-hidden />Sales</span>
        <span className="inline-flex items-center gap-2"><span className="size-3 rounded-sm bg-chart-2" aria-hidden />Running costs</span>
        {!empty && (
          <button type="button" onClick={() => setTable((v) => !v)} aria-pressed={table} className="ml-auto h-11 font-semibold text-accent-ink hover:underline">
            {table ? "Show chart" : "Show table"}
          </button>
        )}
      </div>

      {empty ? (
        <p className="mt-4 rounded-xl bg-surface-2 px-4 py-10 text-center text-sm text-muted">No sales or expenses in the last {days.length} days. The first one you record shows up here.</p>
      ) : table ? (
        <table className="mt-2 w-full text-sm">
          <thead><tr className="border-b border-border text-left text-muted"><th className="py-2 font-medium">Day</th><th className="py-2 text-right font-medium">Sales</th><th className="py-2 text-right font-medium">Running costs</th></tr></thead>
          <tbody>{days.map((d) => <tr key={d.date} className="border-b border-border last:border-0"><td className="py-2">{label(d.date)}</td><td className="tnum py-2 text-right">{money(d.sales)}</td><td className="tnum py-2 text-right">{money(d.costs)}</td></tr>)}</tbody>
        </table>
      ) : (
        <div className="relative mt-4 pl-12">
          <div className="relative h-52" onPointerLeave={() => setActive(null)}>
            {[1, 0.5, 0].map((t) => (
              <div key={t} className="pointer-events-none absolute inset-x-0 border-t border-border" style={{ top: `${(1 - t) * 100}%` }}>
                <span className="tnum absolute right-full -translate-y-1/2 pr-2 text-xs text-faint">{formatMoneyCompact(max * t, { currency }).replace(".00", "")}</span>
              </div>
            ))}
            <div className="absolute inset-0 flex">
              {days.map((d, i) => (
                <div key={d.date} onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)} className={`flex flex-1 items-end justify-center gap-[2px] px-[2px] ${active === i ? "bg-surface-2" : ""}`}>
                  {[["bg-chart-1", d.sales], ["bg-chart-2", d.costs]].map(([c, v]) => (
                    <span key={c as string} className={`bar-in w-full max-w-3 rounded-t-[4px] ${c}`} style={{ height: `${Math.max((Number(v) / max) * 100, 0)}%`, animationDelay: `${i * 22}ms` }} />
                  ))}
                </div>
              ))}
            </div>
            {day && (
              <div role="status" className="pointer-events-none absolute -top-2 z-10 w-44 rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm shadow-lg" style={{ left: `clamp(0px, calc(${((active! + 0.5) / days.length) * 100}% - 5.5rem), calc(100% - 11rem))` }}>
                <p className="font-semibold">{label(day.date)}</p>
                <p className="leader text-muted">Sales<i /><span className="tnum text-ink">{money(day.sales)}</span></p>
                <p className="leader text-muted">Costs<i /><span className="tnum text-ink">{money(day.costs)}</span></p>
              </div>
            )}
          </div>
          <div className="mt-2 flex text-xs text-faint" aria-hidden>
            {days.map((d, i) => <span key={d.date} className="flex-1 text-center">{i % 2 === (days.length - 1) % 2 ? Number(d.date.slice(8)) : ""}</span>)}
          </div>
        </div>
      )}
    </div>
  );
}
