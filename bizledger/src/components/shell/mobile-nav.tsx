"use client";

import { LayoutDashboard, MoreHorizontal, Package, Plus, Receipt } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { can, type Capability, type Role } from "@/lib/permissions";
import type { ModuleSettings } from "@/lib/types";

const TABS = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboard, module: "dashboard" },
  { href: "/sales", label: "Sales", icon: Receipt, module: "sales" },
  { href: "/inventory", label: "Stock", icon: Package, module: "inventory" },
  { href: "/more", label: "More", icon: MoreHorizontal },
] as const;

/** Fixed bottom bar - the primary navigation on a phone. */
export function MobileNav({
  role,
  modules,
  showSaleButton = true,
}: {
  role: Role;
  modules: ModuleSettings;
  showSaleButton?: boolean;
}) {
  const pathname = usePathname();
  const tabs = TABS.filter((t) => {
    if (!("module" in t) || !t.module) return true;
    return modules[t.module as keyof ModuleSettings] !== false;
  });

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 backdrop-blur lg:hidden no-print"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="relative mx-auto flex h-16 max-w-lg items-stretch">
        {tabs.slice(0, 2).map((tab) => (
          <TabLink key={tab.href} tab={tab} pathname={pathname} />
        ))}

        {showSaleButton && can(role, "sales.create" as Capability) && (
          <Link
            href="/sales/new"
            aria-label="New sale"
            className="flex w-20 shrink-0 flex-col items-center justify-center"
          >
            <span className="-mt-7 flex size-14 items-center justify-center rounded-full bg-accent text-white shadow-lg shadow-accent/30 transition-transform active:scale-95">
              <Plus className="size-7" strokeWidth={2.5} />
            </span>
            <span className="mt-0.5 text-[11px] font-semibold text-accent-ink">Sell</span>
          </Link>
        )}

        {tabs.slice(2).map((tab) => (
          <TabLink key={tab.href} tab={tab} pathname={pathname} />
        ))}
      </div>
    </nav>
  );
}

function TabLink({
  tab,
  pathname,
}: {
  tab: (typeof TABS)[number];
  pathname: string;
}) {
  const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
  const Icon = tab.icon;
  return (
    <Link
      href={tab.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors",
        active ? "text-accent-ink" : "text-muted",
      )}
    >
      <Icon className="size-5" strokeWidth={active ? 2.3 : 1.9} />
      {tab.label}
    </Link>
  );
}
