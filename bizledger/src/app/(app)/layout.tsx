import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { requireBusiness } from "@/lib/auth";
import { initials } from "@/lib/format";
import { ROLE_LABELS } from "@/lib/permissions";
import { BusinessSwitcher } from "@/components/shell/business-switcher";
import { Logo } from "@/components/shell/logo";
import { MobileNav } from "@/components/shell/mobile-nav";
import { Sidebar } from "@/components/shell/sidebar";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { PageSkeleton } from "@/components/ui/states";

/**
 * The authenticated app shell.
 *
 * Every page under (app) is per-user, so the session read sits behind a
 * Suspense boundary (required by Cache Components) and streams in.
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas">
      <Suspense fallback={<ShellFallback />}>
        <Shell>{children}</Shell>
      </Suspense>
    </div>
  );
}

async function Shell({ children }: { children: ReactNode }) {
  const { business, profile, role, memberships } = await requireBusiness();
  const isSuspended = business.status === "suspended";

  return (
    <>
      <Sidebar role={role} modules={business.modules ?? {}} businessName={business.name} />

      <div className="lg:pl-60">
        <header className="sticky top-0 z-30 border-b border-border bg-surface/90 backdrop-blur no-print">
          <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
            <Link href="/dashboard" className="flex items-center gap-2 lg:hidden" aria-label="BizLedger home">
              <Logo size={30} />
            </Link>

            <BusinessSwitcher
              memberships={memberships.map((m) => ({
                id: m.business.id,
                name: m.business.name,
                role: m.role,
              }))}
              currentId={business.id}
              currentName={business.name}
              compact
            />

            <div className="ml-auto flex items-center gap-2">
              <span className="hidden text-xs font-semibold text-muted sm:inline">
                {ROLE_LABELS[role]}
              </span>
              <ThemeToggle />
              <Link
                href="/settings?tab=profile"
                className="flex size-10 items-center justify-center rounded-xl border border-border bg-surface text-xs font-bold text-navy transition-colors hover:bg-surface-2"
                title={profile.email ?? profile.full_name ?? "Your account"}
                aria-label="Your account"
              >
                {initials(profile.full_name ?? profile.email ?? "?")}
              </Link>
            </div>
          </div>

          {isSuspended && (
            <div className="bg-negative px-4 py-2 text-center text-xs font-semibold text-white sm:px-6">
              This account is suspended. Renew your subscription to keep recording sales.{" "}
              <Link href="/settings?tab=billing" className="underline">
                Fix billing
              </Link>
            </div>
          )}
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 pb-28 pt-5 sm:px-6 lg:pb-12">
          {children}
        </main>
      </div>

      <MobileNav role={role} modules={business.modules ?? {}} />
    </>
  );
}

function ShellFallback() {
  return (
    <div className="min-h-dvh bg-canvas">
      <div className="fixed inset-y-0 left-0 hidden w-60 border-r border-border bg-surface lg:block" />
      <div className="lg:pl-60">
        <div className="h-16 border-b border-border bg-surface" />
        <div className="mx-auto max-w-7xl px-4 pt-5 sm:px-6">
          <PageSkeleton />
        </div>
      </div>
    </div>
  );
}
