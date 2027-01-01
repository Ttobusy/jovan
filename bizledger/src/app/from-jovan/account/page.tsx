import { redirect } from "next/navigation";
import { retryLinkedStore, switchAccount } from "@/actions/session";
import { Logo } from "@/components/shell/logo";
import { Button } from "@/components/ui/button";
import { Card, CardPad } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { isStoreId } from "@/lib/linked-store";

export const metadata = { title: "Open your linked account", robots: { index: false } };

/** Shown when the signed-in account is not the one linked to the seller's store. */
export default async function LinkedAccountPage({ searchParams }: { searchParams: Promise<{ store?: string; failed?: string }> }) {
  const { store, failed } = await searchParams;
  if (!isStoreId(store)) redirect("/");
  const user = await requireUser();

  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-12">
      <Card className="w-full max-w-md">
        <CardPad className="space-y-5 py-8">
          <Logo size={44} />
          {failed ? (
            <>
              <div>
                <h1 className="page-title">We couldn&apos;t check your store</h1>
                <p className="mt-2 text-sm leading-relaxed text-muted">JOVAN did not answer, so we have not opened an account in case it is the wrong one.</p>
              </div>
              <form action={retryLinkedStore}>
                <input type="hidden" name="store" value={store} />
                <Button type="submit" size="lg" block>Try again</Button>
              </form>
            </>
          ) : (
            <>
              <div>
                <h1 className="page-title">This account isn&apos;t linked to your store</h1>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  BizLedger is signed in as <strong className="break-all font-semibold text-ink">{user.email}</strong>. Your JOVAN store is not linked to that account, so we have not opened it.
                </p>
              </div>
              <form action={switchAccount}>
                <input type="hidden" name="store" value={store} />
                <Button type="submit" size="lg" block>Sign in to my linked account</Button>
              </form>
              <div className="border-t border-border pt-5">
                <p className="text-sm leading-relaxed text-muted">Not linked your store yet? If the account above is yours, make a key in it and paste the key in your JOVAN Settings.</p>
                <Button href="/connect" variant="secondary" size="lg" block className="mt-3">Link my store to this account</Button>
              </div>
            </>
          )}
        </CardPad>
      </Card>
    </main>
  );
}
