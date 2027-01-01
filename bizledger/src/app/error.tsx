"use client";

import { Button } from "@/components/ui/button";
import { Card, CardPad } from "@/components/ui/card";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-[60vh] items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md">
        <CardPad className="space-y-4 py-8 text-center">
          <h1 className="page-title">Something went wrong</h1>
          <p className="text-sm leading-relaxed text-muted">
            We could not load this screen. Your records are safe - try again.
          </p>
          {process.env.NODE_ENV === "development" && error.message && (
            <p className="rounded-xl bg-negative-soft px-3 py-2 text-left text-xs text-negative">
              {error.message}
            </p>
          )}
          <div className="flex flex-col justify-center gap-2 sm:flex-row">
            <Button type="button" onClick={reset}>
              Try again
            </Button>
            <Button href="/dashboard" variant="secondary">
              Back to dashboard
            </Button>
          </div>
        </CardPad>
      </Card>
    </main>
  );
}
