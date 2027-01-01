"use client";
/* eslint-disable @next/next/no-img-element -- the preview is a picture still on this device */

import Link from "next/link";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { transferSentAction } from "@/actions/billing";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import type { PlanBank, PlanPayment } from "@/lib/billing";
import { proofCode } from "@/lib/proof-code";

const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG")}`;
const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX = 700_000;

function Row({ label, value, copy, mono }: { label: string; value: string; copy?: string; mono?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex min-h-16 items-center gap-3 px-4 py-2.5">
      <div className="min-w-0 flex-1">
        <dt className="text-sm text-muted">{label}</dt>
        <dd className={cn("tnum text-lg font-semibold break-words", mono && "font-mono")}>{value}</dd>
      </div>
      {copy && (
        <Button type="button" variant="secondary" aria-label={`Copy ${label.toLowerCase()}`}
          onClick={() => navigator.clipboard.writeText(copy).then(() => setCopied(true), () => undefined)}>
          {copied ? "Copied" : "Copy"}
        </Button>
      )}
    </div>
  );
}

/** Phone screenshots shrink to a readable size, so they go through on slow data. */
async function shrink(file: File): Promise<Blob> {
  if (file.size < 300_000) return file;
  const picture = await createImageBitmap(file);
  for (const [side, quality] of [[1800, 0.84], [1400, 0.75], [1000, 0.6]]) {
    const k = Math.min(1, side / Math.max(picture.width, picture.height));
    const c = document.createElement("canvas");
    c.width = Math.round(picture.width * k);
    c.height = Math.round(picture.height * k);
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff"; // screenshots with transparency
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(picture, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", quality));
    if (blob && blob.size <= MAX) return blob;
  }
  throw new Error("too large");
}

/** The code made from the details, ready to send. */
export function CodeCard({ payment, whatsapp }: { payment: PlanPayment; whatsapp: string }) {
  const code = proofCode(payment.reference);
  const sent = payment.sent_kobo ?? payment.amount_kobo;
  const message = `Hi BizLedger, I have paid for my ${payment.plan_code} plan.\nProof code: ${code}\nSender: ${payment.sender_name}\nAmount: ${naira(sent)}\nBank reference: ${payment.bank_ref}`;
  return (
    <div role="status" className="space-y-4">
      <div>
        <h3 className="font-display text-lg font-semibold">3. Send us your proof code</h3>
        <p className="mt-1 leading-relaxed text-muted">It holds the payment details you entered. We check them against our account, then your plan starts.</p>
      </div>
      <dl className="divide-y divide-border overflow-hidden rounded-xl border border-border-strong">
        <Row label="Your proof code" value={code} copy={code} mono />
        <Row label="Sender" value={payment.sender_name ?? ""} />
        <Row label="Amount sent" value={naira(sent)} />
        <Row label="Bank reference" value={payment.bank_ref ?? ""} />
      </dl>
      {sent !== payment.amount_kobo && <p className="leading-relaxed">The plan costs {naira(payment.amount_kobo)}, so we will settle the difference with you first.</p>}
      <Button href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" size="lg" className="w-full sm:w-auto">
        Send the code on WhatsApp<span className="sr-only"> (opens in a new tab)</span>
      </Button>
    </div>
  );
}

/** Where to pay, then the details of the payment that was made. */
export function TransferCard({ payment, bank, plan }: { payment: PlanPayment; bank: PlanBank; plan: string }) {
  const [shot, setShot] = useState<{ file: File; url: string } | null>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  function take(file: File | undefined) {
    if (!file) return;
    if (!TYPES.includes(file.type)) return setError("Use a JPEG, PNG or WebP picture.");
    setError(null);
    setShot({ file, url: URL.createObjectURL(file) });
  }
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url); }, [shot]);
  useEffect(() => {
    const paste = (e: ClipboardEvent) => take(e.clipboardData?.files[0]);
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  }, []);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); // what was typed stays there if something needs fixing
    const form = new FormData(e.currentTarget);
    if (!shot) { setError("Add the screenshot of your transfer."); input.current?.focus(); return; }
    setError(null);
    start(async () => {
      try {
        form.set("proof", await shrink(shot.file));
      } catch {
        return setError("That picture could not be read or is too large. Try another screenshot.");
      }
      try {
        const out = await transferSentAction(form);
        if (out?.error) setError(out.error);
      } catch (x) {
        if (String((x as { digest?: string }).digest).startsWith("NEXT_REDIRECT")) throw x;
        setError("Your details did not go through. Check your connection and try again.");
      }
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-display text-lg font-semibold">1. Pay from your bank app</h3>
        <dl className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border-strong">
          <Row label="Send exactly" value={naira(payment.amount_kobo)} copy={String(payment.amount_kobo / 100)} />
          <Row label="Account number" value={bank.account_number} copy={bank.account_number} />
          <Row label="Bank" value={bank.bank_name} />
          <Row label="Account name" value={bank.account_name} />
        </dl>
        <p className="mt-3 text-sm leading-relaxed text-muted">Check that your bank shows the same account name before you send. Keep the receipt, because you need it for the next step.</p>
      </div>
      <form onSubmit={submit} className="space-y-4">
        <h3 className="font-display text-lg font-semibold">2. After you pay, enter your payment details</h3>
        <p className="text-sm leading-relaxed text-muted">We turn these into your proof code. You send us the code, and it shows us everything you entered here.</p>
        <input type="hidden" name="reference" value={payment.reference} />
        <label
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}
          className={cn("flex min-h-24 cursor-pointer items-center gap-4 rounded-xl border-2 border-dashed border-border-strong p-4 has-focus-visible:outline-2 has-focus-visible:outline-accent", over && "bg-surface-2")}>
          {shot && <img src={shot.url} alt="Your screenshot" className="h-24 w-16 shrink-0 rounded-lg border border-border object-cover" />}
          <span>
            <span className="block font-semibold">{shot ? "Change the screenshot" : "Add the payment screenshot"}</span>
            <span className="block text-sm text-muted">JPEG, PNG or WebP. Large pictures are made smaller for you.</span>
          </span>
          <input ref={input} type="file" accept={TYPES.join(",")} className="sr-only" onChange={(e) => take(e.target.files?.[0])} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Bank reference or session ID" htmlFor="bank_ref">
            <Input id="bank_ref" name="bank_ref" required minLength={4} maxLength={100} autoComplete="off" aria-describedby="bank_ref_hint" />
            <p id="bank_ref_hint" className="text-sm text-muted">It is on the receipt in your bank app.</p>
          </Field>
          <Field label="Amount you sent (₦)" htmlFor="amount">
            <Input id="amount" name="amount" required inputMode="decimal" defaultValue={payment.amount_kobo / 100} autoComplete="off" />
          </Field>
          <Field label="Name on the account you sent it from" htmlFor="sender" className="sm:col-span-2">
            <Input id="sender" name="sender" required minLength={2} maxLength={100} autoComplete="name" />
          </Field>
        </div>
        <FormMessage>{error}</FormMessage>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Button type="submit" size="lg" loading={pending} disabled={pending} className="w-full sm:w-auto">Get my proof code</Button>
          <Link href="/settings?tab=billing" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Back to plans</Link>
        </div>
        <p className="text-sm leading-relaxed text-muted">A screenshot is not payment by itself. Your {plan.toLowerCase()} plan starts when we see the money in our account.</p>
      </form>
    </div>
  );
}
