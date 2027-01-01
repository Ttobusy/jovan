import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "accent-outline";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-field text-white hover:bg-field-800 active:bg-field-700 dark:bg-[#e7f0eb] dark:text-field dark:hover:bg-white dark:active:bg-white",
  secondary: "bg-surface text-ink border border-border-strong hover:bg-surface-2",
  ghost: "bg-transparent text-muted hover:bg-surface-2 hover:text-ink",
  danger: "bg-negative text-white hover:opacity-90",
  "accent-outline":
    "bg-accent-soft text-accent-ink border border-accent/30 hover:bg-accent hover:text-white",
};

const SIZES: Record<Size, string> = {
  sm: "h-9 px-3 text-sm gap-1.5",
  md: "h-11 px-4 text-sm gap-2",
  lg: "h-12 px-6 text-base gap-2",
};

interface CommonProps {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  block?: boolean;
  className?: string;
  children: ReactNode;
}

type ButtonProps = CommonProps & Omit<ComponentProps<"button">, "children">;
type LinkButtonProps = CommonProps & Omit<ComponentProps<typeof Link>, "children" | "href"> & {
  href: string;
};

export function Button(props: ButtonProps | LinkButtonProps) {
  const {
    variant = "primary",
    size = "md",
    loading = false,
    block = false,
    className,
    children,
    href,
    ...rest
  } = props as CommonProps & { href?: string } & Record<string, unknown>;

  const classes = cn(
    "inline-flex items-center justify-center rounded-xl font-semibold transition-colors",
    "disabled:cursor-not-allowed disabled:opacity-60 active:scale-[0.99]",
    VARIANTS[variant],
    SIZES[size],
    block && "w-full",
    className,
  );

  const content = (
    <>
      {loading && (
        <span
          aria-hidden
          className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      )}
      {children}
    </>
  );

  if (href) {
    return (
      <Link href={href} className={classes} {...(rest as Record<string, unknown>)}>
        {content}
      </Link>
    );
  }

  const { loading: _loading, block: _block, variant: _variant, size: _size, children: _children, ...buttonRest } =
    rest as Record<string, unknown>;

  return (
    <button
      className={classes}
      disabled={loading || Boolean((buttonRest as { disabled?: boolean }).disabled)}
      {...(buttonRest as ComponentProps<"button">)}
    >
      {content}
    </button>
  );
}
