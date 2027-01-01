import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type Tone = "neutral" | "positive" | "negative" | "warning" | "accent" | "navy";

const TONES: Record<Tone, string> = {
  neutral: "bg-surface-2 text-muted border-border",
  positive: "bg-positive-soft text-positive border-positive/25",
  negative: "bg-negative-soft text-negative border-negative/25",
  warning: "bg-warning-soft text-warning border-warning/25",
  accent: "bg-accent-soft text-accent-ink border-accent/25",
  navy: "bg-field text-white border-field",
};

export function Badge({
  children,
  tone = "neutral",
  className,
  dot = false,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        TONES[tone],
        className,
      )}
    >
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

/** Paid / partial / unpaid / overdue / void, in plain words. */
export function StatusBadge({ status }: { status: string }) {
  const tone: Tone =
    status === "paid" || status === "settled" || status === "completed" || status === "active"
      ? "positive"
      : status === "partial" || status === "open" || status === "trial"
        ? "warning"
        : status === "void" || status === "cancelled" || status === "suspended"
          ? "neutral"
          : status === "overdue"
            ? "negative"
            : "neutral";

  const label =
    status === "unpaid" ? "Unpaid" : status.charAt(0).toUpperCase() + status.slice(1);

  return (
    <Badge tone={tone} dot>
      {label}
    </Badge>
  );
}
