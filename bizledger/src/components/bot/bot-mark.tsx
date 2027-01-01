import { cn } from "@/lib/cn";

/** The bot's own rubber stamp: the first letter of the name you gave it. */
export function BotMark({ name, size = 32, className }: { name: string; size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 -rotate-6 items-center justify-center rounded-lg bg-stamp font-display font-bold text-white", className)}
      style={{ width: size, height: size, fontSize: size * 0.56, boxShadow: "inset 0 0 0 2px rgb(255 255 255 / .55)" }}
    >
      {(name.trim()[0] ?? "B").toUpperCase()}
    </span>
  );
}
