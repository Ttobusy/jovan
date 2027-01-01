"use client";

import { useState, useTransition } from "react";
import { createKeyAction, revokeKeyAction } from "@/actions/connect";
import { formatDate, formatRelative } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";

export interface KeyRow { id: string; name: string; prefix: string; created_at: string; last_used_at: string | null }

export function Keys({ keys, origin }: { keys: KeyRow[]; origin: string }) {
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  const guide = developerGuide(origin);

  return (
    <div className="space-y-5">
      {keys.length > 0 && (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {keys.map((k) => (
            <li key={k.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{k.name} <span className="font-mono text-sm text-muted">{k.prefix}…</span></p>
                <p className="text-sm text-muted">{k.last_used_at ? `Last used ${formatRelative(k.last_used_at)}` : `Made ${formatDate(k.created_at)}, not used yet`}</p>
              </div>
              <form action={revokeKeyAction} onSubmit={(e) => { if (!window.confirm(`Turn off “${k.name}”? Whatever uses it stops sending sales straight away.`)) e.preventDefault(); }}>
                <input type="hidden" name="id" value={k.id} />
                <Button type="submit" variant="secondary">Turn off</Button>
              </form>
            </li>
          ))}
        </ul>
      )}

      {fresh ? (
        <div className="space-y-3 rounded-xl bg-slip-mint p-4 text-slip-ink" role="status">
          <p className="font-semibold">Copy this key now. It is shown once.</p>
          <p className="break-all font-mono text-sm">{fresh}</p>
          <div className="flex gap-2">
            <Button onClick={async () => { await navigator.clipboard.writeText(fresh); setCopied(true); }} className="dark:bg-field dark:text-white">{copied ? "Copied" : "Copy key"}</Button>
            <button type="button" className="h-11 px-3 text-sm font-semibold" onClick={() => { setFresh(null); setCopied(false); }}>I&apos;ve saved it</button>
          </div>
        </div>
      ) : (
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await createKeyAction(name); setError(r.error ?? null); if (r.key) { setFresh(r.key); setName(""); } }); }}>
          <Field label="What will use it?" htmlFor="key-name" className="min-w-52 flex-1"><Input id="key-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Restaurant till" /></Field>
          <Button type="submit" loading={pending}>Make a key</Button>
          <p className="w-full text-sm text-muted">One key for each website, till or app. Replacing a lost key? Give the new one the same name, so nothing is recorded twice.</p>
        </form>
      )}
      {error && <FormMessage>{error}</FormMessage>}

      <details className="rounded-xl border border-border">
        <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-semibold">Instructions for whoever does the setup</summary>
        <div className="space-y-3 border-t border-border px-4 py-4 text-sm leading-relaxed">
          <p>Send these to your developer, or to the company behind your till or booking system. Your key is not in them. Give it separately, and only to someone you trust: it can add records and cancel the ones it added, but it can&apos;t read your books.</p>
          <Button variant="secondary" onClick={async () => { try { await navigator.clipboard.writeText(guide); setSent(true); } catch { setError("Your browser did not allow copying. Select the text below instead."); } }}>{sent ? "Copied" : "Copy the instructions"}</Button>
          <pre tabIndex={0} aria-label="Setup instructions" className="max-h-[28rem] overflow-auto whitespace-pre-wrap rounded-xl bg-field p-4 font-mono text-[13px] leading-relaxed text-white scrollbar-thin">{guide}</pre>
        </div>
      </details>
    </div>
  );
}

const developerGuide = (origin: string) => `Sending records to BizLedger

Any system that can make a web request can do this: a website, till, booking system, app, or an automation tool such as Zapier or Make. Send JSON with POST, from a server and never from a web page, with this header:

  Authorization: Bearer YOUR_KEY      (or X-API-Key: YOUR_KEY)

Check the key:  GET ${origin}/api/v1/check

1. A SALE    POST ${origin}/api/v1/sales
{
  "external_id": "ORDER-1001",
  "customer_name": "Ada Obi",
  "payment_method": "transfer",
  "sold_at": "2027-01-15T14:30:00+01:00",
  "items": [
    { "name": "Room, one night", "qty": 2, "unit_price": 30000 },
    { "sku": "RICE-50", "qty": 1 }
  ]
}
external_id is your own order, booking or receipt number. Sending it again is safe and records nothing twice. Only external_id and items are required.
Each item needs one of:
  name and unit_price    anything you sell
  sku                    a product code already in BizLedger
  source_id, name and unit_price    a product you sent in step 3
Optional: paid (if less than the total, the rest becomes a debt), discount, reference, and prices_include_tax.

2. A COST    POST ${origin}/api/v1/expenses
{ "external_id": "BILL-77", "amount": 15000, "description": "Diesel", "category": "Fuel" }

3. YOUR PRODUCTS OR SERVICES (optional)    POST ${origin}/api/v1/products
{
  "items": [
    { "id": "1", "name": "Hair cream", "price": 4000, "stock": 8, "category": "Hair",
      "image": "https://example.com/cream.jpg", "description": "250ml" },
    { "id": "2", "name": "Box braids", "price": 25000, "type": "service" }
  ]
}
Up to 100 at a time. Send a product again when it changes, or with "deleted": true to remove it. Your system then decides its price and stock. If it does not count stock, leave stock out. Lower the stock there when something is sold, and send the product as well as the sale.

4. A REFUND OR CANCELLATION
POST the same external_id to ${origin}/api/v1/cancel-sale
or ${origin}/api/v1/cancel-expense

Answers: 201 saved or cancelled, 200 already done (products always answer 200), 401 wrong key, 422 a problem with the values (explained in "error"), 503 try again shortly. For products, read "results": each one is ok or has its own error.
Amounts are in the currency of the business.`;
