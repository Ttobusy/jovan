import { cn } from "@/lib/cn";

export function Logo({ className, size = 32 }: { className?: string; size?: number }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-xl bg-navy font-bold text-white",
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
      aria-hidden
    >
      B
    </span>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2">
      <Logo size={30} />
      <span className="text-[15px] font-bold tracking-tight text-ink">
        Biz<span className="text-accent-ink">Ledger</span>
      </span>
    </span>
  );
}
