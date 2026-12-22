import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { requireUser } from "@/lib/auth";
import { signOut } from "@/actions/session";
import { Skeleton } from "@/components/ui/states";

export const metadata = { title: "Set up your business" };

export default function OnboardingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="flex h-16 items-center justify-between border-b border-border bg-surface px-4 sm:px-6">
        <Link href="/" className="text-base font-bold tracking-tight">
          Biz<span className="text-accent-ink">Ledger</span>
        </Link>
        <form action={signOut}>
          <button type="submit" className="text-sm font-medium text-muted hover:text-ink">
            Sign out
          </button>
        </form>
      </header>

      {/* Reading the session is runtime data: it streams behind Suspense. */}
      <Suspense fallback={<SetupFallback />}>
        <AuthenticatedShell>{children}</AuthenticatedShell>
      </Suspense>
    </div>
  );
}

async function AuthenticatedShell({ children }: { children: ReactNode }) {
  await requireUser();
  return <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">{children}</main>;
}

function SetupFallback() {
  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-8 sm:px-6">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-4 w-96 max-w-full" />
      <Skeleton className="h-[24rem] w-full rounded-2xl" />
    </main>
  );
}
