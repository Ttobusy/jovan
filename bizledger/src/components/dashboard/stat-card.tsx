import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatMoney, formatPercent } from "@/lib/format";
import { Card, CardPad } from "@/components/ui/card";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";

export interface StatCardProps {
  label: string;
  value: number;
  /** Percentage change against the previous period, if known. */
  delta?: number | null;
  /** Show the value in money format (default) or as a plain number. */
  format?: "money" | "count";
  currency?: string;
  tone?: "default" | "positive" | "negative";
  icon?: ReactNode;
  href?: string;
  /** Extra line under the value, e.g. "4 sales today". */
  footnote?: ReactNode;
  highlight?: boolean;
}

/**
 * One headline number plus how it compares with the previous period.
 * Higher is not always better (money I owe), hence `tone`.
 */
export function StatCard({
  label,
  value,
  delta,
  format = "money",
  currency,
  tone = "default",
  icon,
  href,
  footnote,
  highlight = false,
}: StatCardProps) {
  const display =
    format === "money" ? formatMoney(value, { currency, compactDecimals: false }) : String(value);

  const good = tone === "positive" ? true : tone === "negative" ? false : (delta ?? 0) >= 0;
  const deltaTone =
    delta == null || delta === 0 ? "text-faint" : good ? "text-positive" : "text-negative";

  const body = (
    <CardPad className="flex h-full flex-col justify-between gap-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-muted">{label}</p>
        {icon && (
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg",
              highlight ? "bg-accent-soft text-accent-ink" : "bg-surface-2 text-muted",
            )}
          >
            {icon}
          </span>
        )}
      </div>

      <div>
        <p
          className={cn(
            "tnum truncate text-2xl font-bold tracking-tight",
            highlight && "text-accent-ink",
            value < 0 && "text-negative",
          )}
        >
          {display}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          {delta != null && (
            <span className={cn("inline-flex items-center gap-0.5 font-semibold", deltaTone)}>
              {delta > 0 ? (
                <ArrowUpRight className="size-3.5" />
              ) : delta < 0 ? (
                <ArrowDownRight className="size-3.5" />
              ) : (
                <Minus className="size-3.5" />
              )}
              {formatPercent(delta)}
            </span>
          )}
          <span className="text-faint">vs previous period</span>
        </div>
        {footnote && <p className="mt-1 text-xs text-muted">{footnote}</p>}
      </div>
    </CardPad>
  );

  if (href) {
    return (
      <Link href={href} className="block h-full transition-transform active:scale-[0.99]">
        <Card className="h-full">{body}</Card>
      </Link>
    );
  }

  return <Card className="h-full">{body}</Card>;
}

export { Card as StatCardShell };
