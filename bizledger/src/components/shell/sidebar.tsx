"use client";

import { LogOut, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/actions/session";
import { cn } from "@/lib/cn";
import { can, type Capability, type Role } from "@/lib/permissions";
import type { ModuleSettings } from "@/lib/types";
import { Wordmark } from "./logo";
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
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-field text-white lg:flex no-print">
      <Link href="/dashboard" className="flex h-16 items-center px-5" aria-label="BizLedger dashboard">
        <Wordmark />
      </Link>

      <nav data-tour="more" className="flex-1 space-y-0.5 overflow-y-auto py-3 pl-3 scrollbar-thin" aria-label="Main">
        {items.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-11 items-center gap-3 rounded-l-xl px-3 text-[15px] font-medium transition-colors",
                active
                  ? "bg-canvas font-semibold text-ink"
                  : "text-white/85 hover:bg-white/10 hover:text-white",
              )}
            >
              <Icon className="size-[18px] shrink-0" strokeWidth={active ? 2.2 : 1.9} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="p-3">
        <Link
          href="/sales/new"
          data-tour="sell"
          className="mb-3 flex h-12 items-center justify-center gap-2 rounded-xl bg-paper text-[15px] font-semibold text-slip-ink transition-colors hover:bg-slip-mint"
        >
          <Plus className="size-4" />
          New sale
        </Link>
        <div className="flex items-center gap-2 px-1">
          <p className="min-w-0 flex-1 truncate text-sm text-white/80">{businessName}</p>
          <form action={signOut}>
            <button
              type="submit"
              className="flex size-11 items-center justify-center rounded-lg text-white/80 transition-colors hover:bg-white/10 hover:text-white"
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
