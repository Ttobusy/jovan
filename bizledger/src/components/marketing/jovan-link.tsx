import type { ReactNode } from "react";
import { JOVAN } from "@/lib/plans";

/** Opens JOVAN in a new tab, so whatever was being done here is still here. */
export function JovanLink({ to = "openStore", className, children }: { to?: keyof typeof JOVAN; className?: string; children: ReactNode }) {
  return <a href={JOVAN[to]} target="_blank" rel="noopener" className={className}>{children}<span className="sr-only"> (opens in a new tab)</span></a>;
}
