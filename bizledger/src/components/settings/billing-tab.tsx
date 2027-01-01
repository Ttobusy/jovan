import Link from "next/link";
import { JovanLink } from "@/components/marketing/jovan-link";
import { PlanPicker } from "@/components/settings/plan-picker";
import { CodeCard, TransferCard } from "@/components/settings/transfer-card";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardPad } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/form";
import { COMPANY } from "@/content/company";
import { getPayments, readLimit, readPlan, readPlanBank, type PlanPayment } from "@/lib/billing";
import { formatDate } from "@/lib/format";
import { paymentsReady } from "@/lib/paystack";
import type { PlanLimit, PlanState } from "@/lib/plan-state";
import { planByCode, PLANS } from "@/lib/plans";

const STATUS: Record<PlanPayment["status"], string> = { paid: "Paid", pending: "Not finished", sent: "Being checked", failed: "Did not go through", review: "Being checked" };
const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;

function standing(s: PlanState, limit: PlanLimit | null): [string, string] {
  if (s.kind === "jovan") return ["₦0, free with JOVAN", `There is nothing to pay while ${s.store} is connected to this business.`];
  if (s.kind === "paid") return [`${planByCode(s.plan)?.name ?? "Paid"} plan`, `Paid until ${formatDate(s.until)}.`];
  if (s.kind === "trial") return ["Free days", `Everything is free until ${formatDate(s.until)}.`];
  return [s.plan ? "Plan ended" : "Free days ended", `${s.until ? `Ended on ${formatDate(s.until)}. ` : ""}${limit?.stopped
    ? "New records are off. Everything you recorded is safe, and you can still read it, print it and download it. " + (limit.checking ? "Recording opens again when we confirm your transfer." : "Choose a plan and recording opens again straight away.")
    : limit?.stops_at ? `You can keep recording until ${formatDate(limit.stops_at)}. After that you can still read, print and download everything.` : "Your records are safe."}`];
}

function Result({ payment }: { payment: PlanPayment }) {
  if (payment.status === "paid") return <FormMessage type="success">Payment received. Your {planByCode(payment.plan_code)?.name.toLowerCase()} plan runs until {formatDate(payment.period_end)}.</FormMessage>;
  if (payment.status === "pending") return <FormMessage type="info">Paystack has not confirmed this payment yet. A bank transfer can take a few minutes. This page checks again each time you open it, so there is no need to pay twice.</FormMessage>;
  if (payment.status === "review") return <FormMessage>The amount that arrived is not the price of the plan, so it was not switched on. Send us the payment reference below and we will sort it out.</FormMessage>;
  if (payment.method === "transfer") return <FormMessage>We could not confirm your transfer: {payment.note} <Link href={`/settings?tab=billing&payment=${payment.reference}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Check your details and send them again</Link></FormMessage>;
  return <FormMessage>That payment did not go through. You can try again below.</FormMessage>;
}

export async function BillingTab({ business, payment }: { business: { id: string; status: string; trial_ends_at: string | null }; payment?: string }) {
  // Payments first: checking them can move the plan's date.
  const payments = await getPayments(business.id);
  const [plan, limit, bank] = await Promise.all([readPlan(business.id, business.trial_ends_at), readLimit(business.id), readPlanBank()]);
  const [title, detail] = standing(plan, limit);
  const asked = payments.find((p) => p.reference === payment);
  const sent = payments.find((p) => p.status === "sent");
  const sending = !sent && bank && asked?.method === "transfer" && (asked.status === "pending" || asked.status === "failed") ? asked : null;
  // A refused transfer is the newest thing the owner should know, without following a link to it.
  const refused = payments[0]?.method === "transfer" && payments[0].status === "failed" ? payments[0] : undefined;
  const result = asked && asked.status !== "sent" && !(asked.method === "transfer" && asked.status === "pending") ? asked : refused;
  const ready = paymentsReady();
  const shown = payments.filter((p) => p.status !== "pending" || (p.reference === payment && p.method === "online"));

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {result && <Result payment={result} />}
      <Card>
        <CardPad className="space-y-5">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight">{title}</h2>
            <p className="mt-1 text-muted">{detail}</p>
          </div>
          {plan.kind !== "jovan" && business.status !== "suspended" && (sent
            ? <CodeCard payment={sent} whatsapp={COMPANY.whatsapp.replace(/\D/g, "")} />
            : sending && bank ? <TransferCard payment={sending} bank={bank} plan={planByCode(sending.plan_code)?.name ?? ""} />
            : ready || bank
            ? <PlanPicker key={plan.plan} current={plan.plan} adding={plan.kind !== "ended"} online={ready} transfer={Boolean(bank)} />
            : (
              <div className="space-y-3 text-sm leading-relaxed text-muted">
                <p>{PLANS.map((p) => `${naira(p.naira)} a ${p.code === "yearly" ? "year" : "month"}`).join(" or ")}. Online payment is not switched on yet, so write to us to pay for a plan.</p>
                <Button href={`mailto:${COMPANY.email}`} variant="secondary">Write to us</Button>
              </div>
            ))}
          {business.status === "suspended" && <FormMessage>This account is suspended. Write to us at {COMPANY.email} to reopen it.</FormMessage>}
        </CardPad>
      </Card>

      {plan.kind !== "jovan" && (
        <div className="rounded-xl bg-slip-mint p-5 leading-relaxed text-slip-ink">
          <h2 className="font-display text-lg font-semibold">Or pay nothing with a JOVAN store</h2>
          <p className="mt-1">While your JOVAN store is connected to this business, BizLedger is free. Opening a store costs nothing.</p>
          <p className="mt-2 flex flex-wrap gap-x-6">
            <JovanLink className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Open a store on JOVAN</JovanLink>
            <Link href="/connect" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Connect the one I have</Link>
          </p>
          <p className="mt-1 text-sm">Already linked, but still asked to pay? In JOVAN, open Settings and press &ldquo;Run this store from BizLedger&rdquo;.</p>
        </div>
      )}

      {shown.length > 0 && (
        <Card>
          <CardPad>
            <CardHeader title="Payments" />
            <ul className="mt-3 divide-y divide-border">
              {shown.map((p) => (
                <li key={p.reference} className="py-3">
                  <div className="flex items-baseline justify-between gap-4">
                    <p className="font-semibold">{planByCode(p.plan_code)?.name}, {formatDate(p.created_at)}</p>
                    <p className="tnum font-semibold">{naira(p.amount_kobo / 100)}</p>
                  </div>
                  <p className="text-sm text-muted">{STATUS[p.status]}{p.status === "paid" && p.period_end ? `, covers you until ${formatDate(p.period_end)}` : ""}</p>
                  <p className="mt-0.5 text-xs break-all text-muted">Reference {p.reference}</p>
                </li>
              ))}
            </ul>
          </CardPad>
        </Card>
      )}
    </div>
  );
}
