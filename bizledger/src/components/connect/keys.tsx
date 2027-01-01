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
  const [pending, start] = useTransition();
  const sample = `curl -X POST ${origin}/api/v1/sales \\
  -H "Authorization: Bearer YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "external_id": "ORDER-1001",
    "customer_name": "Ada Obi",
    "payment_method": "transfer",
    "items": [{ "sku": "RICE-50", "qty": 2 }]
  }'`;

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
          <Field label="What will use it?" htmlFor="key-name" className="min-w-52 flex-1"><Input id="key-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Website" /></Field>
          <Button type="submit" loading={pending}>Make a key</Button>
        </form>
      )}
      {error && <FormMessage>{error}</FormMessage>}

      <details className="rounded-xl border border-border">
        <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-semibold">Instructions for your developer</summary>
        <div className="space-y-3 border-t border-border px-4 py-4 text-sm leading-relaxed">
          <p>Call this from your server, never from a web page, because anyone with the key can add records. It can add sales and expenses, and cancel the ones it added. It can&apos;t read your records.</p>
          <pre className="overflow-x-auto rounded-xl bg-field p-4 font-mono text-[13px] leading-relaxed text-white scrollbar-thin">{sample}</pre>
          <ul className="list-disc space-y-1.5 pl-5">
            <li><code className="font-mono">external_id</code> is your own order number. Sending the same one again is safe and records nothing twice.</li>
            <li>An item needs a <code className="font-mono">sku</code> that matches a product code in BizLedger, which takes it out of stock. Or send a <code className="font-mono">name</code> with a <code className="font-mono">unit_price</code>.</li>
            <li>For a cost, post <code className="font-mono">external_id</code>, <code className="font-mono">amount</code>, <code className="font-mono">description</code> and optional <code className="font-mono">category</code> to <code className="font-mono">/api/v1/expenses</code>.</li>
            <li>For a refund, post the same <code className="font-mono">external_id</code> to <code className="font-mono">/api/v1/cancel-sale</code> or <code className="font-mono">/api/v1/cancel-expense</code>. The sale is cancelled and the stock goes back.</li>
            <li>201 means saved, 200 already saved, 401 a wrong key, 422 a problem with the values, explained in <code className="font-mono">error</code>.</li>
          </ul>
        </div>
      </details>
    </div>
  );
}
