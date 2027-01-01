import { cn } from "@/lib/cn";
import { formatShortDate } from "@/lib/format";
import type { CashDay, PnlDay } from "./report-exports";

/** Pure CSS share bars - no chart library, readable on a phone. */
export function ShareBars({
  items,
  money,
  emptyText = "Nothing to show yet.",
}: {
  items: Array<{ label: string; value: number; count?: number }>;
  money: (value: number) => string;
  emptyText?: string;
}) {
  if (items.length === 0) {
    return <p className="rounded-xl bg-surface-2 px-4 py-5 text-center text-sm text-muted">{emptyText}</p>;
  }
  const max = Math.max(...items.map((item) => item.value), 0.01);
  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item.label} className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-medium">{item.label}</span>
            <span className="tnum shrink-0 font-semibold">{money(item.value)}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full bg-accent"
              style={{ width: `${Math.max(2, (item.value / max) * 100)}%` }}
            />
          </div>
          {item.count !== undefined && (
            <p className="text-xs text-faint">
              {item.count} {item.count === 1 ? "entry" : "entries"}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Daily revenue vs expenses, or cash in vs cash out, as paired CSS bars. */
export function DailyBars({
  days,
  mode,
  money,
  emptyText = "No activity on any day in this period.",
}: {
  days: Array<PnlDay | CashDay>;
  mode: "pnl" | "cash";
  money: (value: number) => string;
  emptyText?: string;
}) {
  if (days.length === 0) {
    return <p className="rounded-xl bg-surface-2 px-4 py-5 text-center text-sm text-muted">{emptyText}</p>;
  }

  const pairs = days.map((day) => ({
    date: day.date,
    a: mode === "pnl" ? (day as PnlDay).revenue : (day as CashDay).in,
    b: mode === "pnl" ? (day as PnlDay).expenses : (day as CashDay).out,
  }));
  const max = Math.max(...pairs.flatMap((p) => [p.a, p.b]), 0.01);

  return (
    <ul className="space-y-2.5">
      {pairs.map((pair) => (
        <li key={pair.date} className="grid grid-cols-[68px_1fr_auto] items-center gap-3 text-sm">
          <span className="text-xs font-medium text-muted">{formatShortDate(pair.date)}</span>
          <div className="space-y-1">
            <div className="h-2 overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${Math.max(1, (pair.a / max) * 100)}%` }}
                title={`${mode === "pnl" ? "Revenue" : "Cash in"}: ${money(pair.a)}`}
              />
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-surface-2">
              <div
                className={cn("h-full rounded-full", mode === "pnl" ? "bg-warning" : "bg-negative")}
                style={{ width: `${Math.max(1, (pair.b / max) * 100)}%` }}
                title={`${mode === "pnl" ? "Expenses" : "Cash out"}: ${money(pair.b)}`}
              />
            </div>
          </div>
          <div className="tnum min-w-24 text-right text-xs">
            <span className="block font-semibold text-accent-ink">{money(pair.a)}</span>
            <span className="block text-muted">{money(pair.b)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}
