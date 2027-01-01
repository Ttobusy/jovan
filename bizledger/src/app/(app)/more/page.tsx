import {
  BarChart3,
  Cable,
  CreditCard,
  HandCoins,
  LogOut,
  Receipt,
  Settings,
  Store,
  UserRound,
  Users,
  Wallet,
  Package,
} from "lucide-react";
import Link from "next/link";
import { signOut } from "@/actions/session";
import { requireBusiness } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/permissions";
import { Logo } from "@/components/shell/logo";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { Card } from "@/components/ui/card";
import { can } from "@/lib/permissions";

export const metadata = { title: "More" };

/** Everything that does not fit in the bottom bar, on one thumb-friendly page. */
export default async function MorePage() {
  const { business, profile, role } = await requireBusiness();

  const links = [
    { href: "/expenses", label: "Expenses", icon: Wallet, show: can(role, "expenses.view") },
    { href: "/debts", label: "Debts", icon: HandCoins, show: true },
    { href: "/payroll", label: "Payroll", icon: Users, show: can(role, "payroll.manage") },
    { href: "/reports", label: "Reports", icon: BarChart3, show: can(role, "reports.view") },
    { href: "/inventory", label: "Inventory", icon: Package, show: true },
    { href: "/sales", label: "Sales history", icon: Receipt, show: true },
    { href: "/store", label: "JOVAN store", icon: Store, show: can(role, "keys.manage") },
    { href: "/connect", label: "Connect your business", icon: Cable, show: can(role, "import.run") },
    { href: "/settings", label: "Settings", icon: Settings, show: can(role, "settings.view") },
    { href: "/settings?tab=billing", label: "Billing & plan", icon: CreditCard, show: can(role, "billing.view") },
    { href: "/settings?tab=profile", label: "Your account", icon: UserRound, show: true },
  ].filter((l) => l.show);

  return (
    <div className="space-y-5">
      <Card className="overflow-hidden">
        <div className="flex items-center gap-3 border-b border-border bg-field px-4 py-5 text-white">
          <Logo size={40} />
          <div className="min-w-0">
            <p className="truncate font-semibold">{business.name}</p>
            <p className="text-sm text-white/70">
              {profile.full_name ?? profile.email} · {ROLE_LABELS[role]}
            </p>
          </div>
          <div className="ml-auto">
            <ThemeToggle className="flex size-11 items-center justify-center rounded-xl bg-white/10 text-white" />
          </div>
        </div>

        <nav className="p-2">
          {links.map((link) => {
            const Icon = link.icon;
            return (
              <Link
                key={link.href}
                href={link.href}
                className="flex h-14 items-center gap-3 rounded-xl px-3 text-[15px] font-medium transition-colors hover:bg-surface-2"
              >
                <span className="flex size-9 items-center justify-center rounded-lg bg-surface-2 text-muted">
                  <Icon className="size-[18px]" />
                </span>
                {link.label}
                <span className="ml-auto text-faint" aria-hidden>
                  ›
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-2">
          <form action={signOut}>
            <button
              type="submit"
              className="flex h-14 w-full items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-negative transition-colors hover:bg-negative-soft"
            >
              <span className="flex size-9 items-center justify-center rounded-lg bg-negative-soft">
                <LogOut className="size-[18px]" />
              </span>
              Sign out
            </button>
          </form>
        </div>
      </Card>

      <p className="text-center text-xs text-faint">BizLedger · v1.0</p>
    </div>
  );
}
