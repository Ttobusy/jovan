import Link from "next/link";
import { cn } from "@/lib/cn";

export interface PageTab {
  key: string;
  label: string;
  href: string;
}

/** Section tabs inside a page. Plain links so state lives in the URL. */
export function PageTabs({ tabs, current }: { tabs: PageTab[]; current: string }) {
  return (
    <div
      className="relative -mx-1 mb-5 flex gap-0.5 overflow-x-auto border-b border-border px-1 scrollbar-none"
      role="navigation"
      aria-label="Sections"
    >
      {tabs.map((tab) => {
        const active = tab.key === current;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative shrink-0 whitespace-nowrap px-3.5 py-3 text-sm font-semibold transition-colors",
              active ? "text-accent-ink" : "text-muted hover:text-ink",
            )}
          >
            {tab.label}
            {active && (
              <span aria-hidden className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent" />
            )}
          </Link>
        );
      })}
    </div>
  );
}
