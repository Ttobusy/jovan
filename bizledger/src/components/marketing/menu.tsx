"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

export function MarketingMenu({ links }: { links: Array<{ href: string; label: string }> }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <div className="lg:hidden">
      <button type="button" aria-expanded={open} aria-controls="site-menu" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen((v) => !v)} className="-mr-2.5 flex size-11 items-center justify-center">
        {open ? <X className="size-6" /> : <Menu className="size-6" />}
      </button>
      {open && (
        <nav id="site-menu" aria-label="Main" className="page-in absolute inset-x-0 top-16 h-[calc(100dvh-4rem)] bg-field px-5 pt-4">
          {links.map((l) => <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block border-b border-white/20 py-4 font-display text-3xl font-semibold tracking-tight">{l.label}</Link>)}
        </nav>
      )}
    </div>
  );
}
