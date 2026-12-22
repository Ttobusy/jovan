import Link from "next/link";
import { type ReactNode } from "react";
import { Logo } from "@/components/shell/logo";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="flex h-16 items-center px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo size={32} />
          <span className="text-base font-bold tracking-tight">
            Biz<span className="text-accent-ink">Ledger</span>
          </span>
        </Link>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 pb-12 pt-2 sm:px-6">
        <div className="w-full max-w-md">{children}</div>
      </main>

      <footer className="px-4 pb-6 text-center text-xs text-faint sm:px-6">
        <Link href="/" className="hover:text-muted">
          Back to home
        </Link>
        <span className="mx-2">·</span>
        <span>Sales, expenses, stock and profit in one place.</span>
      </footer>
    </div>
  );
}
