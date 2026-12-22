"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/cn";

export type PeriodKey = "today" | "yesterday" | "7d" | "30d" | "month" | "custom";

const OPTIONS: Array<{ key: PeriodKey; label: string }> = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "month", label: "This month" },
  { key: "custom", label: "Custom" },
];

/** Date filter chips. Values live in the URL so links are shareable. */
export function DateRangeChips({ value }: { value: PeriodKey }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function select(key: PeriodKey) {
    const params = new URLSearchParams(searchParams.toString());
    if (key === "custom") {
      const today = new Date();
      const monthAgo = new Date(today.getTime() - 30 * 86_400_000);
      params.set("from", monthAgo.toISOString().slice(0, 10));
      params.set("to", today.toISOString().slice(0, 10));
      params.set("period", "custom");
    } else {
      params.set("period", key);
      params.delete("from");
      params.delete("to");
    }
    router.push(`${pathname}?${params.toString()}`);
  }

  return (
    <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 scrollbar-thin" role="group" aria-label="Date range">
      {OPTIONS.map((option) => (
        <button
          key={option.key}
          type="button"
          onClick={() => select(option.key)}
          aria-pressed={value === option.key}
          className={cn(
            "h-9 shrink-0 rounded-full border px-3.5 text-sm font-semibold transition-colors",
            value === option.key
              ? "border-navy bg-navy text-white dark:border-accent dark:bg-accent dark:text-white"
              : "border-border bg-surface text-muted hover:border-border-strong hover:text-ink",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
