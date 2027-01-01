"use client";

import { Ban, CreditCard, Printer } from "lucide-react";
import { useActionState, useState } from "react";
import {
  recordPaymentAction,
  voidSaleAction,
  type SaleActionState,
} from "@/actions/sales";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";

export interface ReceiptMethod {
  id: string;
  name: string;
  kind: string;
}

const initialState: SaleActionState = {};

export function PrintButton({ label = "Print receipt" }: { label?: string }) {
  return (
    <Button type="button" variant="secondary" onClick={() => window.print()}>
      <Printer className="size-4" />
      {label}
    </Button>
  );
}

export function ReceiptActions({
  saleId,
  balance,
  total,
  amountPaid,
  currency,
  symbol,
  methods,
  canPay,
  canVoid,
  isVoid,
}: {
  saleId: string;
  balance: number;
  total: number;
  amountPaid: number;
  currency: string;
  symbol: string | null;
  methods: ReceiptMethod[];
  canPay: boolean;
  canVoid: boolean;
  isVoid: boolean;
}) {
  const [payOpen, setPayOpen] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const money = (value: number) => formatMoney(value, { currency, symbol });

  const showPay = canPay && !isVoid && balance > 0.005;
  const showVoid = canVoid && !isVoid;

  if (!showPay && !showVoid) return null;

  return (
    <>
      {showPay && (
        <Button type="button" onClick={() => setPayOpen(true)}>
          <CreditCard className="size-4" />
          Record payment
        </Button>
      )}
      {showVoid && (
        <Button
          type="button"
          variant="secondary"
          onClick={() => setVoidOpen(true)}
          className="text-negative hover:bg-negative-soft"
        >
          <Ban className="size-4" />
          Void sale
        </Button>
      )}

      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Record a payment"
        description={`Balance due: ${money(balance)}`}
      >
        <RecordPaymentForm
          saleId={saleId}
          balance={balance}
          currency={currency}
          symbol={symbol}
          methods={methods}
          onDone={() => setPayOpen(false)}
        />
      </Modal>

      <Modal
        open={voidOpen}
        onClose={() => setVoidOpen(false)}
        title="Void this sale?"
        description="Records are never deleted - this sale will stay on file marked as void."
      >
        <VoidSaleForm saleId={saleId} onDone={() => setVoidOpen(false)} />
      </Modal>
    </>
  );
}

function RecordPaymentForm({
  saleId,
  balance,
  currency,
  symbol,
  methods,
  onDone,
}: {
  saleId: string;
  balance: number;
  currency: string;
  symbol: string | null;
  methods: ReceiptMethod[];
  onDone: () => void;
}) {
  const [state, action, pending] = useActionState(recordPaymentAction, initialState);
  const [amount, setAmount] = useState(String(Math.round(balance * 100) / 100));
  const [methodId, setMethodId] = useState(methods[0]?.id ?? "cash");
  const chosen = methods.find((m) => m.id === methodId) ?? methods[0] ?? {
    id: "cash",
    name: "Cash",
    kind: "cash",
  };
  const money = (value: number) => formatMoney(value, { currency, symbol });

  if (state.paid) {
    const stillOwed = Math.max(0, Math.round((Number(state.total ?? balance) - Number(state.amountPaid ?? 0)) * 100) / 100);
    return (
      <div className="space-y-4">
        <FormMessage type="success">
          Payment recorded.{" "}
          {stillOwed <= 0.005
            ? "This sale is now paid in full."
            : `Balance remaining: ${money(stillOwed)}.`}
        </FormMessage>
        <Button type="button" block onClick={onDone}>
          Done
        </Button>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="sale_id" value={saleId} />
      <input type="hidden" name="method_kind" value={chosen.kind} />
      <input type="hidden" name="method_name" value={chosen.name} />

      <Field label="Amount received" htmlFor="payment-amount" hint={`Balance ${money(balance)}`}>
        <Input
          id="payment-amount"
          name="amount"
          type="number"
          inputMode="decimal"
          min="0.01"
          max={balance}
          step="0.01"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="tnum h-12 text-lg font-semibold"
        />
      </Field>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setAmount(String(Math.round(balance * 100) / 100))}
          className="rounded-full border border-border bg-surface px-3 py-1 text-xs font-semibold text-muted transition-colors hover:border-border-strong hover:text-ink"
        >
          Full balance · {money(balance)}
        </button>
      </div>

      <div>
        <p className="mb-1.5 text-sm font-medium">How did they pay?</p>
        <div className="flex flex-wrap gap-2">
          {methods.map((method) => (
            <button
              key={method.id}
              type="button"
              onClick={() => setMethodId(method.id)}
              aria-pressed={method.id === chosen.id}
              className={cn(
                "h-11 rounded-xl border px-4 text-sm font-semibold transition-colors",
                method.id === chosen.id
                  ? "border-accent bg-accent text-white"
                  : "border-border-strong bg-surface text-ink hover:bg-surface-2",
              )}
            >
              {method.name}
            </button>
          ))}
        </div>
      </div>

      <Field label="Note" htmlFor="payment-note" hint="Optional">
        <Input
          id="payment-note"
          name="note"
          placeholder="e.g. Balance paid on delivery"
          maxLength={300}
        />
      </Field>

      {state.error && <FormMessage>{state.error}</FormMessage>}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          {pending ? "Saving…" : "Save payment"}
        </Button>
      </div>
    </form>
  );
}

function VoidSaleForm({ saleId, onDone }: { saleId: string; onDone: () => void }) {
  const [state, action, pending] = useActionState(voidSaleAction, initialState);

  if (state.voided) {
    return (
      <div className="space-y-4">
        <FormMessage type="success">
          Sale voided. Any stock sold has been put back, and this sale no longer counts in your
          sales or profit.
        </FormMessage>
        <Button type="button" block onClick={onDone}>
          Done
        </Button>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="sale_id" value={saleId} />
      <div className="rounded-xl bg-warning-soft px-3.5 py-3 text-sm leading-relaxed text-warning">
        Voiding puts the stock back on the shelf and takes this sale out of your sales and profit
        figures. Money recorded on it comes off cash received, and any unpaid balance is cancelled.
        If the customer paid you, give it back. The receipt stays on file, marked as void.
      </div>
      <Field label="Why are you voiding it?" htmlFor="void-reason">
        <Textarea
          id="void-reason"
          name="reason"
          required
          minLength={3}
          maxLength={300}
          placeholder="e.g. Customer returned the goods"
        />
      </Field>

      {state.error && <FormMessage>{state.error}</FormMessage>}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onDone}>
          Keep sale
        </Button>
        <Button type="submit" variant="danger" loading={pending}>
          {pending ? "Voiding…" : "Void sale"}
        </Button>
      </div>
    </form>
  );
}
