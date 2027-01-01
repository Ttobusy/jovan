import Link from "next/link";
import type { ReactNode } from "react";
import { MarketingMenu } from "@/components/marketing/menu";
import { Wordmark } from "@/components/shell/logo";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { COMPANY } from "@/content/company";

const LINKS = [
  { href: "/#free", label: "Free with JOVAN" },
  { href: "/demo", label: "Live demo" },
  { href: "/#connect", label: "How it links" },
  { href: "/pricing", label: "Pricing" },
  { href: "/about", label: "About" },
];

/** Public pages. Nothing here reads the session, so they are served as static HTML. */
export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas">
      <a href="#main" className="sr-only z-[70] rounded-xl bg-paper px-4 py-3 font-semibold text-slip-ink focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
      <p className="bg-slip-mint px-5 pt-2.5 text-center sm:pt-0 text-[15px] leading-snug text-slip-ink sm:px-8">
        Sell on JOVAN and BizLedger costs you ₦0, not ₦50,000 a year.{" "}
        <Link href="/#free" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">See how it works</Link>
      </p>
      <header className="sticky top-0 z-40 bg-field text-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-5 sm:px-8">
          <Link href="/" aria-label="BizLedger home" className="mr-auto"><Wordmark size={34} /></Link>
          <nav aria-label="Main" className="hidden items-center lg:flex">
            {LINKS.map((l) => <Link key={l.href} href={l.href} className="flex h-11 items-center px-3.5 text-[15px] font-medium text-white/90 hover:text-white hover:underline hover:underline-offset-[6px]">{l.label}</Link>)}
            <Link href="/login" className="flex h-11 items-center px-3.5 text-[15px] font-medium text-white/90 hover:text-white hover:underline hover:underline-offset-[6px]">Sign in</Link>
          </nav>
          <Link href="/signup" className="ml-1 inline-flex h-11 items-center rounded-xl bg-paper px-4 text-[15px] font-semibold text-slip-ink hover:bg-slip-mint">Start free</Link>
          <MarketingMenu links={[...LINKS, { href: "/login", label: "Sign in" }]} />
        </div>
      </header>

      <main id="main" className="overflow-x-clip">{children}</main>

      <footer className="bg-[#0a2a21] text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-start justify-between gap-x-16 gap-y-8 px-5 py-12 sm:px-8">
          <div className="max-w-sm">
            <Wordmark size={34} />
            <p className="mt-4 leading-relaxed text-white/85">Sales, stock, expenses, debts and payroll for businesses that run without an accountant.</p>
            {COMPANY.registration && <p className="mt-2 text-sm text-white/80">{COMPANY.registration}</p>}
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-12">
            {[...LINKS, { href: "/signup", label: "Create an account" }, { href: "/login", label: "Sign in" }].map((l) => <Link key={l.href} href={l.href} className="flex min-h-11 items-center text-white/90 hover:underline hover:underline-offset-4">{l.label}</Link>)}
          </nav>
          <div className="space-y-2">
            {COMPANY.email && <a href={`mailto:${COMPANY.email}`} className="flex min-h-11 items-center text-white/90 hover:underline">{COMPANY.email}</a>}
            {COMPANY.phone && <a href={`tel:${COMPANY.phone.replace(/\D/g, "").replace(/^0/, "+234")}`} className="flex min-h-11 items-center text-white/90 hover:underline">{COMPANY.phone}</a>}
            {COMPANY.whatsapp && <a href={`https://wa.me/${COMPANY.whatsapp.replace(/\D/g, "")}`} className="flex min-h-11 items-center text-white/90 hover:underline">Chat on WhatsApp</a>}
            <ThemeToggle className="flex size-11 items-center justify-center rounded-xl border border-white/30 text-white" />
          </div>
        </div>
      </footer>
    </div>
  );
}
