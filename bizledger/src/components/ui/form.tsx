"use client";

import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Label({
  htmlFor,
  children,
  hint,
  className,
}: {
  htmlFor?: string;
  children: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className={cn("flex items-baseline justify-between gap-2 text-sm font-medium", className)}
    >
      <span>{children}</span>
      {hint && <span className="text-xs font-normal text-faint">{hint}</span>}
    </label>
  );
}

const FIELD =
  "w-full rounded-xl border border-border-strong bg-surface px-3.5 text-base text-ink placeholder:text-faint " +
  "focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:bg-surface-2 " +
  "disabled:text-faint transition-colors";

const SIZES = {
  md: "h-11",
  lg: "h-12 text-base",
  sm: "h-9 text-sm",
} as const;

type FieldSize = keyof typeof SIZES;

export function Input({
  className,
  size = "md",
  invalid,
  ...rest
}: Omit<ComponentProps<"input">, "size"> & { size?: FieldSize; invalid?: boolean }) {
  return (
    <input
      className={cn(
        FIELD,
        SIZES[size],
        invalid && "border-negative focus:border-negative focus:ring-negative/25",
        className,
      )}
      {...rest}
    />
  );
}

export function Select({
  className,
  size = "md",
  invalid,
  children,
  ...rest
}: Omit<ComponentProps<"select">, "size"> & { size?: FieldSize; invalid?: boolean }) {
  return (
    <select
      className={cn(
        FIELD,
        SIZES[size],
        "appearance-none bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2212%22%20height%3D%2212%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%235a6c85%22%20stroke-width%3D%222.5%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpolyline%20points%3D%226%209%2012%2015%2018%209%22%2F%3E%3C%2Fsvg%3E')] bg-[length:12px] bg-[right_0.9rem_center] bg-no-repeat pr-9",
        invalid && "border-negative",
        className,
      )}
      {...rest}
    >
      {children}
    </select>
  );
}

export function Textarea({
  className,
  invalid,
  ...rest
}: ComponentProps<"textarea"> & { invalid?: boolean }) {
  return (
    <textarea
      className={cn(FIELD, "min-h-24 py-2.5 leading-relaxed", invalid && "border-negative", className)}
      {...rest}
    />
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
  className,
}: {
  label?: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      {label && (
        <Label htmlFor={htmlFor} hint={hint}>
          {label}
        </Label>
      )}
      {children}
      {error && <p className="text-sm text-negative">{error}</p>}
    </div>
  );
}

/** Inline result of a form submission - errors and confirmations. */
export function FormMessage({
  type = "error",
  children,
}: {
  type?: "error" | "success" | "info";
  children: ReactNode;
}) {
  if (!children) return null;
  const styles = {
    error: "bg-negative-soft text-negative border-negative/25",
    success: "bg-positive-soft text-positive border-positive/25",
    info: "bg-accent-soft text-accent-ink border-accent/25",
  }[type];
  return (
    <p
      role={type === "error" ? "alert" : "status"}
      className={cn("rounded-xl border px-3.5 py-2.5 text-sm font-medium", styles)}
    >
      {children}
    </p>
  );
}
