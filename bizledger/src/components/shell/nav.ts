"use client";

import {
  BarChart3,
  Cable,
  HandCoins,
  LayoutDashboard,
  Package,
  Receipt,
  Settings,
  Store,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { Capability } from "@/lib/permissions";
import type { ModuleSettings } from "@/lib/types";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Hidden when the caller's role does not cover it. */
  capability?: Capability;
  /** Hidden when the business has switched the module off. */
  module?: keyof ModuleSettings;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, module: "dashboard" },
  { href: "/sales", label: "Sales", icon: Receipt, module: "sales" },
  { href: "/expenses", label: "Expenses", icon: Wallet, module: "expenses", capability: "expenses.view" },
  { href: "/inventory", label: "Inventory", icon: Package, module: "inventory" },
  { href: "/debts", label: "Debts", icon: HandCoins, module: "debts" },
  { href: "/payroll", label: "Payroll", icon: Users, capability: "payroll.manage" },
  { href: "/reports", label: "Reports", icon: BarChart3, module: "reports", capability: "reports.view" },
  { href: "/store", label: "JOVAN store", icon: Store, capability: "keys.manage" },
  { href: "/connect", label: "Connect", icon: Cable, capability: "import.run" },
  { href: "/settings", label: "Settings", icon: Settings, capability: "settings.view" },
];

/** Nav items this user is allowed to see, for this business's modules. */
export function visibleNav(
  role: string | null,
  modules: ModuleSettings | null | undefined,
  canFn: (role: string | null, capability: Capability) => boolean,
): NavItem[] {
  return NAV_ITEMS.filter((item) => {
    if (item.module && modules && modules[item.module] === false) return false;
    if (item.capability && !canFn(role, item.capability)) return false;
    return true;
  });
}
