"use client";

import { LogOut, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/actions/session";
import { cn } from "@/lib/cn";
import { can, type Capability, type Role } from "@/lib/permissions";
import type { ModuleSettings } from "@/lib/types";
import { Logo } from "./logo";
import { visibleNav } from "./nav";

export function Sidebar({
  role,
  modules,
  businessName,
}: {
  role: Role;
  modules: ModuleSettings;
  businessName: string;
}) {
  const pathname = usePathname();
  const items = visibleNav(role, modules, can as (r: string | null, c: Capability) => boolean);

  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border bg-surface lg:flex no-print">
      <div className="flex h-16 items-center gap-2.5 border-b border-border px-5">
        <Logo size={30} />
        <span className="text-[15px] font-bold tracking-tight">
          Biz<span className="text-accent-ink">Ledger</span>
        </span>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-3 scrollbar-thin" aria-label="Main">
        {items.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors",
                active
                  ? "bg-navy text-white dark:bg-surface-2 dark:text-ink"
                  : "text-muted hover:bg-surface-2 hover:text-ink",
              )}
            >
              <Icon className="size-[18px] shrink-0" strokeWidth={active ? 2.2 : 1.9} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-border p-3">
        <Link
          href="/sales/new"
          className="mb-3 flex h-11 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-white transition-colors hover:bg-accent-hover"
        >
          <Plus className="size-4" />
          New sale
        </Link>
        <div className="flex items-center gap-2 px-1">
          <p className="min-w-0 flex-1 truncate text-xs text-muted">{businessName}</p>
          <form action={signOut}>
            <button
              type="submit"
              className="flex size-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="size-4" />
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}
