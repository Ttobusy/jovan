import { Package } from "lucide-react";
import { cn } from "@/lib/cn";

/** The shop's own photo, loaded from where the shop keeps it. */
export function ProductPhoto({ src, className }: { src: string | null; className?: string }) {
  const box = cn("size-11 shrink-0 rounded-lg bg-surface-2 object-cover", className);
  if (!src) return <span className={cn(box, "flex items-center justify-center text-faint")} aria-hidden><Package className="size-5" /></span>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className={box} />;
}
