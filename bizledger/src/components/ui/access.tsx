import { ArrowLeft, Lock } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";

/** Friendly "not your page" panel instead of a crash when a role lacks access. */
export function AccessDenied({
  title = "This page is not available to your role",
  description = "Ask the business owner if you need access.",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="card card-pad">
      <EmptyState
        icon={<Lock className="size-5" />}
        title={title}
        description={description}
        action={
          <Button href="/dashboard" variant="secondary">
            Back to dashboard
          </Button>
        }
      />
    </div>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-ink"
    >
      <ArrowLeft className="size-4" />
      {children}
    </Link>
  );
}
