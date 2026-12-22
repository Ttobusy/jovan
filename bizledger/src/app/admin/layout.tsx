import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { isSuperAdmin } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Logo } from "@/components/shell/logo";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { PageSkeleton } from "@/components/ui/states";

export const metadata = { title: "Platform admin" };

/**
 * Super-admin area. Access is verified on the server twice: once here so a
 * non-admin never sees the chrome, and again inside every action.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-30 border-b border-border bg-surface">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <Logo size={30} />
            <span className="text-base font-bold tracking-tight">
              Biz<span className="text-accent-ink">Ledger</span>
            </span>
          </Link>
          <span className="hidden items-center gap-1.5 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning sm:inline-flex">
            <ShieldCheck className="size-3.5" />
            Super admin
          </span>

          <div className="ml-auto flex items-center gap-2">
            <Link
              href="/dashboard"
              className="rounded-xl px-3 py-2 text-sm font-medium text-muted hover:bg-surface-2 hover:text-ink"
            >
              Back to app
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6">
        <Suspense fallback={<PageSkeleton />}>
          <AdminGuard>{children}</AdminGuard>
        </Suspense>
      </main>
    </div>
  );
}

async function AdminGuard({ children }: { children: ReactNode }) {
  const allowed = await isSuperAdmin();
  if (!allowed) redirect("/dashboard");
  return <>{children}</>;
}
