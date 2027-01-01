import { cn } from "@/lib/cn";

/** A headline figure that shrinks to fit its card. A cut-off amount is a wrong amount. */
export function FitNumber({ children, className }: { children: string; className?: string }) {
  return (
    <div className="@container">
      <p
        className={cn("tnum whitespace-nowrap font-semibold leading-tight tracking-tight", className)}
        style={{ fontSize: `min(1.5rem, ${(100 / (children.length * 0.62)).toFixed(1)}cqi)` }}
      >
        {children}
      </p>
    </div>
  );
}
