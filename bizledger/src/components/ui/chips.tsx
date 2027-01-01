import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** A link styled like the date/filter chips. State lives in the URL. */
export function ChipLink({
  href,
  active = false,
  children,
}: {
  href: string;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex h-11 shrink-0 sm:h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors",
        active
          ? "border-field bg-field text-white dark:border-accent dark:bg-accent dark:text-white"
          : "border-border bg-surface text-muted hover:border-border-strong hover:text-ink",
      )}
    >
      {children}
    </Link>
  );
}

export function ChipRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      className="relative -mx-1 flex max-w-[calc(100%+0.5rem)] gap-1.5 overflow-x-auto px-1 pb-1 scrollbar-none"
      role="group"
      aria-label={label}
    >
      {children}
    </div>
  );
}
