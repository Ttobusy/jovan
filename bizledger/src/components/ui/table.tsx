import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Responsive table: a real table on screens >= sm, stacked cards below that,
 * so a phone user never has to scroll sideways.
 */
export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto scrollbar-thin", className)}>
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  );
}

export function THead({ children }: { children: ReactNode }) {
  return (
    <thead className="hidden sm:table-header-group">
      <tr className="border-b border-border text-left text-xs font-semibold uppercase tracking-wide text-faint">
        {children}
      </tr>
    </thead>
  );
}

export function TH({
  children,
  align = "left",
  className,
}: {
  children?: ReactNode;
  align?: "left" | "right" | "center";
  className?: string;
}) {
  return (
    <th
      scope="col"
      className={cn(
        "px-3 py-2.5 font-semibold",
        align === "right" && "text-right",
        align === "center" && "text-center",
        className,
      )}
    >
      {children}
    </th>
  );
}

export function TRow({
  children,
  className,
  href,
}: {
  children: ReactNode;
  className?: string;
  href?: string;
}) {
  return (
    <tr
      className={cn(
        "border-b border-border last:border-0",
        href && "cursor-pointer transition-colors hover:bg-surface-2",
        className,
      )}
      data-href={href}
    >
      {children}
    </tr>
  );
}

export function TD({
  children,
  align = "left",
  className,
  label,
  colSpan,
}: {
  children?: ReactNode;
  align?: "left" | "right" | "center";
  className?: string;
  /** Shown as a small caption above the value on mobile. */
  label?: ReactNode;
  colSpan?: number;
}) {
  return (
    <td
      colSpan={colSpan}
      className={cn(
        "px-3 py-3 align-middle",
        align === "right" && "text-right",
        align === "center" && "text-center",
        className,
      )}
    >
      {label && (
        <span className="mr-2 text-xs font-medium text-faint sm:hidden">{label}</span>
      )}
      {children}
    </td>
  );
}
