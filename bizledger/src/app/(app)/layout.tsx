import Link from "next/link";
import { after } from "next/server";
import { Suspense, type ReactNode } from "react";
import { requireBusiness } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { initials } from "@/lib/format";
import { recheckStore } from "@/lib/jovan-check";
import type { Proposal } from "@/lib/bot/types";
import { readLimit, readPlan } from "@/lib/billing";
import { can, ROLE_LABELS } from "@/lib/permissions";
import { planNotice } from "@/lib/plan-state";
import { createClient } from "@/lib/supabase/server";
import { AppBot } from "@/components/bot/app-bot";
import { BusinessSwitcher } from "@/components/shell/business-switcher";
import { Logo } from "@/components/shell/logo";
import { MobileNav } from "@/components/shell/mobile-nav";
import { RowLinks } from "@/components/shell/row-links";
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
  const { business, profile, role, memberships, user } = await requireBusiness();
  const db = await createClient();
  const [{ data: bot }, { data: waiting }, plan, limit, transfers] = await Promise.all([
    db.from("assistants").select("name, tour_done_at").eq("business_id", business.id).eq("user_id", user.id).maybeSingle(),
    db.from("bot_tasks").select("id, tool, title, details, status").eq("business_id", business.id).eq("user_id", user.id).eq("status", "proposed").order("created_at", { ascending: false }).limit(5),
    can(role, "billing.view") ? readPlan(business.id, business.trial_ends_at) : null,
    readLimit(business.id),
    // Only the platform admin is told that a customer's transfer needs checking.
    profile.is_super_admin ? db.from("plan_payments").select("reference", { count: "exact", head: true }).eq("status", "sent").then((r) => r.count ?? 0) : 0,
  ]);
  const suggestions = [
    can(role, "expenses.view") ? "Spent 5,000 on fuel" : "What sold today?",
    "Who owes me?",
    ...(can(role, "payroll.manage") ? ["Prepare payroll"] : []),
    ...(can(role, "expenses.view") ? ["How much did I make this month?"] : ["What is low in stock?"]),
  ];
  after(() => recheckStore(business.id)); // once the page has been sent
  const isSuspended = business.status === "suspended";
  const notice = isSuspended ? null : plan ? planNotice(plan, limit) : limit?.stopped ? "New records are off until the owner chooses a plan. You can still see everything." : null;

  return (
    <AppBot key={business.id} name={bot?.name ?? null} tourDone={Boolean(bot?.tour_done_at)} waiting={(waiting ?? []) as Proposal[]} suggestions={suggestions}>
      <Sidebar role={role} modules={business.modules ?? {}} businessName={business.name} />

      <div className="lg:pl-60">
        <header className="sticky top-0 z-30 border-b border-border bg-canvas no-print">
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
              <span className="hidden text-sm text-muted sm:inline">
                {ROLE_LABELS[role]}
              </span>
              <ThemeToggle />
              <Link
                href="/settings?tab=profile"
                className="flex size-11 items-center justify-center rounded-xl border border-border bg-surface text-xs font-bold text-ink transition-colors hover:bg-surface-2"
                title={profile.email ?? profile.full_name ?? "Your account"}
                aria-label="Your account"
              >
                {initials(profile.full_name ?? profile.email ?? "?")}
              </Link>
            </div>
          </div>

          {isSuspended && (
            <div className="bg-negative px-4 py-2 text-center text-xs font-semibold text-white sm:px-6">
              This account is suspended, so new records are off.{" "}
              <Link href="/settings?tab=billing" className="underline">
                See what to do
              </Link>
            </div>
          )}
          {transfers > 0 && (
            <div role="status" className="flex min-h-11 flex-wrap items-center justify-center gap-x-2 bg-slip-mint px-4 text-center text-sm text-slip-ink sm:px-6">
              {transfers === 1 ? "A BizLedger customer has sent proof of payment." : `${transfers} BizLedger customers have sent proof of payment.`}
              <Link href="/admin" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Check {transfers === 1 ? "it" : "them"}</Link>
            </div>
          )}
          {notice && (
            <div role="status" className={cn("flex min-h-11 flex-wrap items-center justify-center gap-x-2 px-4 pt-1.5 text-center sm:pt-0 text-sm text-slip-ink sm:px-6", limit?.stopped ? "bg-slip-pink" : "bg-slip-mint", !plan && "pb-1.5 sm:pb-0")}>
              {notice}
              {plan && (
                <Link href="/settings?tab=billing" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                  {limit?.checking ? "See the payment" : "Choose a plan"}
                </Link>
              )}
            </div>
          )}
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 pb-28 pt-5 sm:px-6 lg:pb-12">
          {children}
        </main>
      </div>

      <RowLinks />
      <MobileNav role={role} modules={business.modules ?? {}} />
    </AppBot>
  );
}

function ShellFallback() {
  return (
    <div className="min-h-dvh bg-canvas">
      <div className="fixed inset-y-0 left-0 hidden w-60 bg-field lg:block" />
      <div className="lg:pl-60">
        <div className="h-16 border-b border-border" />
        <div className="mx-auto max-w-7xl px-4 pt-5 sm:px-6">
          <PageSkeleton />
        </div>
      </div>
    </div>
  );
}
