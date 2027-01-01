import Link from "next/link";
import type { ReactNode } from "react";
import { requireBusiness } from "@/lib/auth";
import type { ImportKind } from "@/lib/import";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Importer } from "@/components/connect/importer";
import { Keys, type KeyRow } from "@/components/connect/keys";
import { JovanLink } from "@/components/marketing/jovan-link";
import { AccessDenied } from "@/components/ui/access";
import { Button } from "@/components/ui/button";
import { Card, CardPad } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/states";

export const metadata = { title: "Connect your business" };

export default async function ConnectPage() {
  const { business, role } = await requireBusiness();
  if (!can(role, "import.run")) return <AccessDenied />;
  const owner = can(role, "keys.manage");
  const db = await createClient();
  const { data: keys } = owner
    ? await db.from("api_keys").select("id, name, prefix, created_at, last_used_at").eq("business_id", business.id).is("revoked_at", null).order("created_at")
    : { data: [] };
  const kinds: ImportKind[] = ["products", "expenses", "sales", "customers", "debts", ...(owner ? (["employees"] as const) : [])];

  return (
    <>
      <PageHeader title="Connect your business" description="Bring in what you already have, then keep it coming in from your website, your till and your team." />
      <div className="space-y-5">
        <Section title="Spreadsheets and bank statements" slip="bg-slip-blue"><Importer kinds={kinds} /></Section>
        {owner && (
          <Section title="Your website, till or other software" slip="bg-slip-pink">
            <p className="mb-3 max-w-prose"><strong className="font-semibold">BizLedger is free with a JOVAN store.</strong> Make a key named JOVAN below, then paste it in <JovanLink to="settings" className="font-semibold text-accent-ink underline underline-offset-4">JOVAN under Settings, BizLedger</JovanLink>. Your JOVAN products then appear in Inventory as they are listed, and each paid order is recorded as a sale. You don&apos;t need a developer. No store yet? <JovanLink className="font-semibold text-accent-ink underline underline-offset-4">Open your store on JOVAN</JovanLink>.</p>
            <p className="mb-5 max-w-prose"><strong className="font-semibold">Any other business can connect too.</strong> A shop, restaurant, hotel, school or salon, with a website, till, booking system or app that can send its records out. Its sales, costs and products then arrive here as they happen. Make one key for each and name it after what will use it. Whoever looks after that system does the setup once, with the instructions below.</p>
            <Keys keys={(keys ?? []) as KeyRow[]} origin={(process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "")} />
          </Section>
        )}
        <div className="grid gap-5 md:grid-cols-2">
          <Section title="Your team" slip="bg-slip-mint">
            <p className="mb-4 text-muted">Each person records from their own phone with their own account. Sales staff never see costs, profit or payroll.</p>
            <Button href="/settings?tab=team" variant="secondary">{owner ? "Add people" : "See the team"}</Button>
          </Section>
          <Section title="WhatsApp" slip="bg-paper border-b border-border">
            <p className="text-muted">Nothing to set up. Receipts, payment reminders and payslips open in your own WhatsApp, already written. You press send. Add phone numbers to your <Link href="/debts" className="font-semibold text-accent-ink underline underline-offset-4">customers</Link> so each one opens the right chat.</p>
          </Section>
        </div>
      </div>
    </>
  );
}

function Section({ title, slip, children }: { title: string; slip: string; children: ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <div className={`h-2 ${slip}`} aria-hidden />
      <CardPad className="sm:p-6"><h2 className="mb-3 font-display text-xl font-semibold tracking-tight">{title}</h2>{children}</CardPad>
    </Card>
  );
}
