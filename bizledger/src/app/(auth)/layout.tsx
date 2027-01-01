import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/shell/logo";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-canvas lg:grid-cols-[1fr_1.1fr]">
      <aside className="relative hidden overflow-hidden bg-field p-12 text-white lg:flex lg:flex-col">
        <Link href="/" aria-label="BizLedger home" className="w-fit"><Wordmark size={38} /></Link>
        <p className="mt-auto max-w-[10ch] font-display text-6xl font-bold leading-[0.96] tracking-[-0.03em]">Write the sale once.</p>
        <div className="relative mt-14 h-52" aria-hidden>
          {["bg-slip-mint", "bg-slip-blue", "bg-slip-pink"].map((c, i) => <div key={c} className={`slip absolute top-0 h-64 w-56 ${c}`} style={{ left: 190 - i * 62, transform: `rotate(${9 - i * 4}deg)` }} />)}
          <div className="slip absolute left-0 top-0 h-64 w-56 -rotate-3 px-5 pt-5 tnum text-[13px]"><p className="font-sans text-base font-semibold">Sale</p><p className="leader mt-4">2 Palm oil 5L<i />12,500</p><p className="leader mt-1.5">Paid<i />8,000</p><p className="leader mt-1.5">Balance<i />4,500</p></div>
        </div>
      </aside>
      <div className="flex min-h-dvh flex-col">
        <header className="flex h-16 items-center px-5 lg:hidden"><Link href="/" aria-label="BizLedger home"><Wordmark size={34} /></Link></header>
        <main className="flex flex-1 items-center justify-center px-4 pb-12 pt-2 sm:px-6"><div className="w-full max-w-md">{children}</div></main>
        <footer className="px-5 pb-6 text-center text-sm text-muted">
          <Link href="/demo" className="inline-flex min-h-11 items-center px-3 hover:underline">Try the demo first</Link>
          <Link href="/about" className="inline-flex min-h-11 items-center px-3 hover:underline">Where your records are kept</Link>
        </footer>
      </div>
    </div>
  );
}
