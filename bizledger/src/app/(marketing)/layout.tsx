import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/shell/logo";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { Button } from "@/components/ui/button";
import { TRIAL_DAYS } from "@/lib/plans";

/**
 * Marketing pages (landing, pricing).
 *
 * Nothing here reads the session, so every route in this group prerenders as
 * static HTML - fast first paint, cheap to serve.
 */
export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-40 border-b border-border bg-canvas/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5" aria-label="BizLedger home">
            <Logo size={32} />
            <span className="text-base font-bold tracking-tight">
              Biz<span className="text-accent-ink">Ledger</span>
            </span>
          </Link>

          <nav className="ml-6 hidden items-center gap-1 md:flex" aria-label="Main">
            <NavLink href="/#features">Features</NavLink>
            <NavLink href="/pricing">Pricing</NavLink>
            <NavLink href="/#how">How it works</NavLink>
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <Button href="/login" variant="ghost" size="sm" className="hidden sm:inline-flex">
              Sign in
            </Button>
            <Button href="/signup" size="sm">
              Start free
            </Button>
          </div>
        </div>
      </header>

      <main>{children}</main>

      <footer className="border-t border-border bg-surface">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
          <div>
            <Logo size={30} />
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted">
              Sales, expenses, stock, debts and profit in one place - built for businesses that do
              not have an accountant.
            </p>
          </div>

          <FooterColumn
            title="Product"
            links={[
              { href: "/#features", label: "Features" },
              { href: "/pricing", label: "Pricing" },
              { href: "/#how", label: "How it works" },
              { href: "/signup", label: "Start free trial" },
            ]}
          />

          <FooterColumn
            title="Modules"
            links={[
              { href: "/pricing", label: "Sales & receipts" },
              { href: "/pricing", label: "Stock & inventory" },
              { href: "/pricing", label: "Debts & reminders" },
              { href: "/pricing", label: "Reports & exports" },
            ]}
          />

          <div>
            <p className="text-sm font-semibold">Ready when you are</p>
            <p className="mt-2 text-sm text-muted">
              {TRIAL_DAYS} days free. No card required. Cancel any time.
            </p>
            <Button href="/signup" variant="accent-outline" size="sm" className="mt-3">
              Create free account
            </Button>
          </div>
        </div>

        <div className="border-t border-border px-4 py-5 text-center text-xs text-faint sm:px-6">
          © 2026 BizLedger. All rights reserved.
        </div>
      </footer>
    </div>
  );
}

function NavLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="rounded-lg px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink"
    >
      {children}
    </Link>
  );
}

function FooterColumn({
  title,
  links,
}: {
  title: string;
  links: Array<{ href: string; label: string }>;
}) {
  return (
    <div>
      <p className="text-sm font-semibold">{title}</p>
      <ul className="mt-2.5 space-y-2">
        {links.map((link) => (
          <li key={link.label}>
            <Link href={link.href} className="text-sm text-muted transition-colors hover:text-ink">
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
