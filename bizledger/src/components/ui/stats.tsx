import type { ReactNode } from "react";
import { FitNumber } from "@/components/ui/fit-number";
import { cn } from "@/lib/cn";

const TONES = {
  default: "text-ink",
  positive: "text-positive",
  negative: "text-negative",
  warning: "text-warning",
  accent: "text-accent-ink",
} as const;

export type StatTone = keyof typeof TONES;

/** Compact headline number used at the top of list and report pages. */
export function MiniStat({
  label,
  value,
  hint,
  tone = "default",
  icon,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  tone?: StatTone;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("card p-4", className)}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-muted">{label}</p>
        {icon && (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted">
            {icon}
          </span>
        )}
      </div>
      <div className="mt-2">
        {typeof value === "string" ? (
          <FitNumber className={TONES[tone]}>{value.replace(/\.00$/, "")}</FitNumber>
        ) : (
          <p className={cn("tnum text-xl font-semibold tracking-tight sm:text-2xl", TONES[tone])}>{value}</p>
        )}
      </div>
      {hint && <p className="mt-1 text-xs leading-relaxed text-muted">{hint}</p>}
    </div>
  );
}
