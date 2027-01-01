import { JovanLink } from "@/components/marketing/jovan-link";
import { StoreFrame } from "@/components/store/store-frame";
import { AccessDenied } from "@/components/ui/access";
import { Button } from "@/components/ui/button";
import { Card, CardPad } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/states";
import { requireBusiness } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { linkedStore } from "@/lib/store";

export const metadata = { title: "JOVAN store" };

export default async function StorePage() {
  const { business, role } = await requireBusiness();
  if (!can(role, "keys.manage")) return <AccessDenied />;
  const name = await linkedStore(business.id);
  if (name) return <StoreFrame key={business.id} name={name} />;
  return (
    <>
      <PageHeader title="JOVAN store" description="Link your store once, then run it from here." />
      <Card className="max-w-2xl"><CardPad className="space-y-4 sm:p-6">
        <p>Your products, orders, discounts, storefront and payments all open on this page. Whatever you do on JOVAN shows here, and whatever you do here shows on JOVAN.</p>
        <ol className="list-decimal space-y-2 pl-5">
          <li>In Connect, make a key named JOVAN and copy it.</li>
          <li>Paste it in <JovanLink to="settings" className="font-semibold text-accent-ink underline underline-offset-4">JOVAN Settings</JovanLink>.</li>
          <li>Come back to this page.</li>
        </ol>
        <div className="flex flex-wrap items-center gap-3">
          <Button href="/connect">Go to Connect</Button>
          <JovanLink className="inline-flex min-h-11 items-center text-sm font-semibold text-accent-ink underline underline-offset-4">No store yet? Open one free</JovanLink>
        </div>
      </CardPad></Card>
    </>
  );
}
