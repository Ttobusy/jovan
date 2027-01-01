import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Responsive table: a real table on screens >= sm, stacked cards below that,
 * so a phone user never has to scroll sideways.
 */
export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("relative overflow-x-auto scrollbar-thin", className)}>
      <table className="w-full border-collapse text-sm max-sm:block max-sm:[&>tbody]:block max-sm:[&>tfoot]:block">{children}</table>
    </div>
  );
}

export function THead({ children }: { children: ReactNode }) {
  return (
    <thead className="hidden sm:table-header-group">
      <tr className="border-b border-border text-left text-xs font-semibold text-faint">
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
        "border-b border-border last:border-0 max-sm:grid max-sm:grid-cols-2 max-sm:gap-x-4 max-sm:gap-y-3 max-sm:p-4",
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
        "min-w-0 px-3 py-3 align-middle max-sm:p-0 max-sm:first:col-span-2",
        align === "right" && "sm:text-right",
        align === "center" && "sm:text-center",
        colSpan ? "max-sm:col-span-2" : null,
        className,
      )}
    >
      {label && (
        <span className="mb-0.5 block text-xs font-medium text-muted sm:hidden">{label}</span>
      )}
      {children}
    </td>
  );
}
