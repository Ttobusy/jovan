"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Makes a whole table row open its record. The link inside stays the real, keyboard-reachable one. */
export function RowLinks() {
  const router = useRouter();
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      if (e.defaultPrevented || el.closest("a,button,input,select,label,summary") || getSelection()?.toString()) return;
      const href = el.closest<HTMLElement>("tr[data-href]")?.dataset.href;
      if (href) router.push(href);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [router]);
  return null;
}
