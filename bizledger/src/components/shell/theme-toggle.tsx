"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

const html = () => document.documentElement;
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(html(), { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

export function ThemeToggle({ className }: { className?: string }) {
  // Null on the server: the saved theme is only known in the browser.
  const dark = useSyncExternalStore(subscribe, () => html().classList.contains("dark"), () => null);

  function toggle() {
    html().classList.toggle("dark", !dark);
    try {
      localStorage.setItem("bl-theme", dark ? "light" : "dark");
    } catch {
      /* storage blocked: the class still applies for this visit */
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      className={className ?? "flex size-11 items-center justify-center rounded-xl border border-border bg-surface text-muted transition-colors hover:text-ink"}
    >
      {dark === null ? <span className="size-5" /> : dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </button>
  );
}
