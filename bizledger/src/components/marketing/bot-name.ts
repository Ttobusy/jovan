"use client";

import { useSyncExternalStore } from "react";

const KEY = "bl-bot-name";
export const DEFAULT_BOT = "Kemi";
const listeners = new Set<() => void>();
let value: string | null = null;

function read(): string {
  if (value === null) {
    try { value = localStorage.getItem(KEY) ?? ""; } catch { value = ""; }
  }
  return value;
}

/** The name a visitor types on the homepage, used across it and in the demo. */
export function useBotName(): [string, (name: string) => void] {
  const name = useSyncExternalStore((fn) => (listeners.add(fn), () => void listeners.delete(fn)), read, () => "");
  return [name, (next) => {
    value = next.slice(0, 24);
    try { if (value.trim()) localStorage.setItem(KEY, value.trim()); else localStorage.removeItem(KEY); } catch { /* private mode */ }
    listeners.forEach((fn) => fn());
  }];
}
