"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { storeTicketAction } from "@/actions/store";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { JOVAN_URL } from "@/lib/plans";

/** Each tab is JOVAN's own page, so both sites always do the same things. */
const TABS = [
  ["overview", "Overview", "vendor-dashboard"],
  ["orders", "Orders", "vendor-orders"],
  ["products", "Products", "vendor-products"],
  ["storefront", "Online store", "vendor-storefront"],
  ["discounts", "Discounts", "vendor-marketing"],
  ["customers", "Customers", "vendor-customers"],
  ["reviews", "Reviews", "vendor-reviews"],
  ["payments", "Payments", "vendor-payouts"],
  ["analytics", "Analytics", "vendor-analytics"],
  ["design", "AI Studio", "ai-studio"],
  ["settings", "Settings", "vendor-settings"],
] as const;

const isDark = () => document.documentElement.classList.contains("dark");

export function StoreFrame({ name }: { name: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const frame = useRef<HTMLIFrameElement>(null);
  const shown = useRef("");
  const signedInAt = useRef(0);
  const [src, setSrc] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const tab = TABS.find((t) => t[0] === params.get("page")) ?? TABS[0];
  const edit = params.get("edit");
  const wanted = `${tab[2]}.html${params.get("do") === "add" ? "#add" : edit && /^[\w-]{1,64}$/.test(edit) ? `#edit=${edit}` : ""}`;
  const wantedNow = useRef(wanted);
  useEffect(() => { wantedNow.current = wanted; }, [wanted]);

  const signIn = useCallback(async () => {
    setProblem(null);
    setReady(false);
    signedInAt.current = Date.now();
    shown.current = "";
    const { ticket, error } = await storeTicketAction().catch(() => ({ ticket: undefined, error: "You seem to be offline. Check your connection and try again." }));
    if (!ticket) return setProblem(error ?? "JOVAN did not open. Try again.");
    // After the #, so the pass is never sent in an address or kept in a log.
    setSrc(`${JOVAN_URL}/bizledger.html?v=${Date.now()}#${new URLSearchParams({ t: ticket, p: wantedNow.current, m: isDark() ? "dark" : "light" })}`);
  }, []);

  useEffect(() => {
    const t = setTimeout(signIn, 0);
    return () => clearTimeout(t);
  }, [signIn]);

  const say = useCallback((message: object) => frame.current?.contentWindow?.postMessage({ bizledger: message }, JOVAN_URL), []);

  // The tab changed here: show that page.
  useEffect(() => {
    if (!ready) return;
    if (wanted.includes("#") || shown.current !== tab[2]) say({ go: wanted });
  }, [ready, wanted, tab, say]);

  useEffect(() => {
    const hear = (e: MessageEvent) => {
      if (e.origin !== JOVAN_URL || e.source !== frame.current?.contentWindow) return;
      const m = (e.data as { jovan?: { at?: string; changed?: boolean; signIn?: boolean; error?: string } } | null)?.jovan;
      if (!m) return;
      if (typeof m.at === "string") {
        shown.current = m.at;
        setReady(true);
        setProblem(null);
        // A link inside the page moved on: move the tab too.
        const now = TABS.find((t) => t[2] === m.at);
        if (now && !wantedNow.current.startsWith(`${now[2]}.html`)) window.history.replaceState(null, "", `/store?page=${now[0]}`);
      }
      if (m.changed) router.refresh();
      if (m.signIn) {
        if (Date.now() - signedInAt.current > 20_000) void signIn();
        else setProblem("JOVAN could not keep you signed in here. Your browser may be blocking it.");
      }
      if (typeof m.error === "string") setProblem(m.error.slice(0, 200));
    };
    window.addEventListener("message", hear);
    const look = new MutationObserver(() => say({ mode: isDark() ? "dark" : "light" }));
    look.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => { window.removeEventListener("message", hear); look.disconnect(); };
  }, [router, say, signIn]);

  useEffect(() => {
    if (!src || ready) return;
    const t = setTimeout(() => setProblem("JOVAN is taking too long to open."), 20_000);
    return () => clearTimeout(t);
  }, [src, ready]);

  const bar = useRef<HTMLElement>(null);
  useEffect(() => { bar.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [tab]);

  return (
    <div className="-mx-4 -mb-28 -mt-5 flex h-[calc(100dvh-8rem-1px-env(safe-area-inset-bottom))] flex-col sm:-mx-6 lg:-mb-12 lg:h-[calc(100dvh-4rem-1px)]">
      <h1 className="sr-only">{name} on JOVAN</h1>
      <nav ref={bar} aria-label="JOVAN store" className="flex shrink-0 gap-1 overflow-x-auto border-b border-border bg-surface px-3 [scrollbar-width:none] sm:px-5">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-current={key === tab[0] ? "page" : undefined}
            onClick={() => window.history.pushState(null, "", `/store?page=${key}`)}
            className={cn("h-12 shrink-0 border-b-2 px-3 text-sm font-semibold transition-colors", key === tab[0] ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink")}
          >
            {label}
          </button>
        ))}
      </nav>
      <div className="relative min-h-0 flex-1">
        {src && <iframe ref={frame} src={src} title={`${name} on JOVAN`} allow="clipboard-write" className={cn("absolute inset-0 size-full border-0", !ready && "invisible")} />}
        {problem ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-canvas p-6 text-center" role="alert">
            <p className="max-w-sm">{problem}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => void signIn()}>Try again</Button>
              <a href={`${JOVAN_URL}/${tab[2]}.html`} target="_blank" rel="noopener" className="inline-flex h-11 items-center px-3 text-sm font-semibold text-accent-ink underline underline-offset-4">Open JOVAN instead<span className="sr-only"> (opens in a new tab)</span></a>
            </div>
          </div>
        ) : !ready && (
          <p className="absolute inset-0 flex items-center justify-center text-muted" role="status">Opening your store…</p>
        )}
      </div>
    </div>
  );
}
