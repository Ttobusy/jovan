import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardPad } from "@/components/ui/card";
import { Logo } from "@/components/shell/logo";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-12">
      <Card className="w-full max-w-md text-center">
        <CardPad className="space-y-5 py-10">
          <div className="mx-auto flex justify-center">
            <Logo size={44} />
          </div>
          <div>
            <p className="tnum text-sm text-accent-ink">Page 404</p>
            <h1 className="page-title mt-2">We could not find that page</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              The link may be out of date, or the page may have moved. Your records are safe.
            </p>
          </div>
          <div className="flex flex-col justify-center gap-2 sm:flex-row">
            <Button href="/">Go to home</Button>
            <Button href="/dashboard" variant="secondary">
              Go to dashboard
            </Button>
          </div>
        </CardPad>
      </Card>
    </main>
  );
}
