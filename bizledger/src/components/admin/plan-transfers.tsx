"use client";
/* eslint-disable @next/next/no-img-element -- private screenshots must not pass through the image cache */

import { useActionState, useState } from "react";
import { decideTransfer, savePlanBank, type AdminState, type TransferRow } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardPad } from "@/components/ui/card";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import type { PlanBank } from "@/lib/billing";
import { formatRelative } from "@/lib/format";
import { proofCode } from "@/lib/proof-code";

const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG")}`;

function Transfer({ row }: { row: TransferRow }) {
  const [asking, setAsking] = useState<"yes" | "no" | null>(null);
  const [seen, setSeen] = useState(false);
  const close = () => { setAsking(null); setSeen(false); };
  const [state, action, pending] = useActionState(async (s: AdminState, f: FormData) => {
    const out = await decideTransfer(s, f);
    if (out.error) setSeen(false); // React clears the tick after every send
    else close();
    return out;
  }, {});
  const yes = asking === "yes", code = proofCode(row.reference);
  const settled = row.status === "paid" || row.status === "review";
  const short = row.sent_kobo !== null && row.sent_kobo !== row.amount_kobo;
  return (
    <li className="space-y-3 py-4">
      <div className="flex flex-wrap items-start gap-4">
        {row.sent_at && (
          <a href={`/admin/proof/${row.reference}`} target="_blank" rel="noopener noreferrer" className="shrink-0 text-center text-sm font-semibold underline underline-offset-4">
            <img src={`/admin/proof/${row.reference}`} alt="Payment screenshot" loading="lazy" className="mb-1 h-28 w-20 rounded-lg border border-border bg-surface-2 object-cover" />
            Open
          </a>
        )}
        <div className="min-w-0 flex-1 basis-56 text-sm leading-relaxed text-muted">
          <p className="text-base font-semibold text-ink">{row.business}, <span className="tnum">{naira(row.amount_kobo)}</span> {row.plan_code}</p>
          {row.sent_at && <p>Proof code <span className="font-mono font-semibold text-ink">{code}</span></p>}
          {row.sent_at && <p>Sender <span className="font-semibold text-ink">{row.sender_name}</span></p>}
          {row.sent_at && <p>Amount sent <span className="tnum font-semibold text-ink">{naira(row.sent_kobo ?? row.amount_kobo)}</span></p>}
          {row.sent_at && <p>Bank reference <span className="font-semibold break-all text-ink">{row.bank_ref}</span></p>}
          <p>
            {row.status === "sent" ? `Proof sent ${formatRelative(row.sent_at!)}`
              : row.status === "failed" ? `Refused: ${row.note}`
              : row.status === "pending" ? `Started ${formatRelative(row.created_at)}, no payment details yet`
              : `Confirmed ${formatRelative(row.decided_at ?? row.created_at)}`}
          </p>
        </div>
        {!settled && (
          <div className="flex gap-2">
            <Button type="button" variant={row.status === "sent" ? "primary" : "secondary"} onClick={() => setAsking("yes")}>Confirm payment</Button>
            {row.status === "sent" && <Button type="button" variant="secondary" onClick={() => setAsking("no")}>Refuse</Button>}
          </div>
        )}
      </div>
      {row.twin && <FormMessage>The same bank reference was also sent for {row.twin}. One transfer cannot pay for two plans.</FormMessage>}
      {short && !settled && <FormMessage>The owner says they sent {naira(row.sent_kobo!)}, but the plan costs {naira(row.amount_kobo)}. Settle the difference before you confirm.</FormMessage>}
      <Modal open={asking !== null} onClose={close} size="sm"
        title={yes ? `Confirm the payment from ${row.business}?` : `Refuse the payment from ${row.business}?`}
        description={yes
          ? `Their ${row.plan_code} plan starts straight away. This cannot be undone here.`
          : "The plan does not start. The owner sees your reason and can correct their details and send the code again."}>
        <form action={action} className="space-y-4">
          <input type="hidden" name="reference" value={row.reference} />
          <input type="hidden" name="arrived" value={yes ? "yes" : "no"} />
          {yes ? (
            <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm leading-relaxed">
              <input type="checkbox" name="seen" checked={seen} onChange={(e) => setSeen(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]" />
              <span>I opened my bank app and <strong className="tnum">{naira(row.amount_kobo)}</strong>{row.sender_name ? <> from <strong>{row.sender_name}</strong></> : null} is there. A screenshot alone is not payment.</span>
            </label>
          ) : (
            <Field label="Reason the owner will see" htmlFor={`note-${row.reference}`}>
              <Input id={`note-${row.reference}`} name="note" required minLength={3} maxLength={300} defaultValue="No transfer with these details has arrived." />
            </Field>
          )}
          <FormMessage>{state.error}</FormMessage>
          <div className="flex gap-2.5">
            <Button type="submit" block variant={yes ? "primary" : "danger"} loading={pending} disabled={pending || (yes && !seen)}>{yes ? "Payment received" : "Refuse it"}</Button>
            <Button type="button" variant="secondary" block onClick={close} disabled={pending}>Cancel</Button>
          </div>
        </form>
      </Modal>
    </li>
  );
}

function BankForm({ bank }: { bank: PlanBank | null }) {
  const [state, action, pending] = useActionState(savePlanBank, {});
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <Field label="Bank" htmlFor="bank_name"><Input id="bank_name" name="bank_name" required minLength={2} maxLength={60} defaultValue={bank?.bank_name} autoComplete="off" /></Field>
      <Field label="Account number" htmlFor="account_number"><Input id="account_number" name="account_number" required inputMode="numeric" pattern="[0-9 \-]{10,14}" title="10 digits" defaultValue={bank?.account_number} autoComplete="off" /></Field>
      <Field label="Name on the account" htmlFor="account_name" className="sm:col-span-2"><Input id="account_name" name="account_name" required minLength={2} maxLength={100} defaultValue={bank?.account_name} autoComplete="off" /></Field>
      <div className="space-y-3 sm:col-span-2">
        {state.message ? <FormMessage type="success">{state.message}</FormMessage> : <FormMessage>{state.error}</FormMessage>}
        <Button type="submit" loading={pending} disabled={pending}>{bank ? "Save changes" : "Turn on bank transfer"}</Button>
      </div>
    </form>
  );
}

export function PlanTransfers({ rows, bank, typed, found }: { rows: TransferRow[]; bank: PlanBank | null; typed: string; found: { rows: TransferRow[]; message?: string } | null }) {
  const waiting = rows.filter((r) => r.status === "sent"), rest = rows.filter((r) => r.status !== "sent");
  return (
    <Card>
      <CardPad className="space-y-5">
        <div>
          <CardHeader title="Check a payment" description="Paste the proof code the customer sent you to see their payment details. A bank reference works too." />
          <form action="/admin" method="get" className="mt-3 flex flex-wrap gap-2.5">
            <Input name="pay" defaultValue={typed} maxLength={300} required placeholder="BZ-7K3M9QXT-4" aria-label="Proof code or bank reference" autoComplete="off" className="min-w-0 flex-1 basis-56" />
            <Button type="submit" variant="secondary">Find it</Button>
          </form>
          {found && (
            <div role="status" className="mt-3">
              {found.message && <FormMessage type="info">{found.message}</FormMessage>}
              {found.rows.length > 0 && <ul className="divide-y divide-border rounded-xl bg-surface-2 px-4">{found.rows.map((r) => <Transfer key={r.reference} row={r} />)}</ul>}
            </div>
          )}
        </div>
        <div className="border-t border-border pt-5">
          <CardHeader title={waiting.length ? `Transfers to check (${waiting.length})` : "Transfers to check"} description="Find each one in your bank app first. A plan starts only when you confirm it." />
          {waiting.length
            ? <ul className="mt-2 divide-y divide-border">{waiting.map((r) => <Transfer key={r.reference} row={r} />)}</ul>
            : <p className="mt-3 text-muted">{bank ? "Nothing is waiting." : "Customers can pay by transfer once you add your account below."}</p>}
        </div>
        {rest.length > 0 && (
          <details className="border-t border-border pt-2">
            <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-4 font-semibold">Started or refused in the last 30 days ({rest.length}) <span className="underline underline-offset-4">Show</span></summary>
            <ul className="divide-y divide-border">{rest.map((r) => <Transfer key={r.reference} row={r} />)}</ul>
          </details>
        )}
        <details className="border-t border-border pt-2" open={!bank}>
          <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-4 font-semibold">{bank ? <>Paid into {bank.bank_name}, account ending {bank.account_number.slice(-4)} <span className="underline underline-offset-4">Change</span></> : "Your account for plan payments"}</summary>
          <p className="mt-1 mb-4 text-sm leading-relaxed text-muted">Every signed-in customer who pays by transfer sees these details. Check the number twice: money sent to a wrong account is hard to get back.</p>
          <BankForm key={bank?.account_number} bank={bank} />
        </details>
      </CardPad>
    </Card>
  );
}
