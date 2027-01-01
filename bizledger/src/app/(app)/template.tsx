import type { ReactNode } from "react";

/** A short settle between pages. Turned off by reduced motion in globals.css. */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="page-in">{children}</div>;
}
