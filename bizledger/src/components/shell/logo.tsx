import { cn } from "@/lib/cn";

/** One sale, and the copies it makes. */
export function LogoArt() {
  return (
    <>
      <path d="M26 10h26v34H26z" fill="#BFD9EE" />
      <path d="M19 15h26v34H19z" fill="#F6C9CF" />
      <path d="M12 20h26v36l-3.25-3-3.25 3-3.25-3-3.25 3-3.25-3-3.25 3-3.25-3L12 56z" fill="#FDFEFC" />
      <path d="M17 28h16M17 35h16M17 42h9" stroke="#0E3B2E" strokeWidth="3" />
    </>
  );
}

export function Logo({ className, size = 32 }: { className?: string; size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={cn("shrink-0 rounded-lg bg-field", className)} aria-hidden>
      <LogoArt />
    </svg>
  );
}

export function Wordmark({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <Logo size={size} />
      <span className="font-display text-lg font-semibold tracking-tight">BizLedger</span>
    </span>
  );
}
