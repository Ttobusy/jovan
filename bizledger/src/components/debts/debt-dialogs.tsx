"use client";

import { MessageCircle, Plus, Wallet } from "lucide-react";
import { useActionState, useState } from "react";
import {
  createDebtAction,
  payDebtAction,
  updateDebtDetailsAction,
  type DebtState,
} from "@/actions/debts";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";

const initialState: DebtState = {};

export interface DebtMethod {
  id: string;
  name: string;
  kind: string;
}

const FALLBACK_METHODS: DebtMethod[] = [
  { id: "cash", name: "Cash", kind: "cash" },
  { id: "transfer", name: "Transfer", kind: "transfer" },
  { id: "pos", name: "POS", kind: "pos" },
];

// ---------------------------------------------------------------------------
// Add a manual debt
// ---------------------------------------------------------------------------
export function AddDebtButton({
  direction,
  symbol,
}: {
  direction: "receivable" | "payable";
  symbol: string | null;
}) {
  const [open, setOpen] = useState(false);
  const receivable = direction === "receivable";
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus className="size-4" />
        {receivable ? "Add money owed to me" : "Add money I owe"}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={receivable ? "Someone owes you money" : "You owe someone money"}
        description={
          receivable
            ? "Save a balance so you can follow up and record payments later."
            : "Keep track of what you still need to pay a supplier or anyone else."
        }
      >
        <AddDebtForm
          direction={direction}
          symbol={symbol}
          onDone={() => setOpen(false)}
        />
      </Modal>
    </>
  );
}

function AddDebtForm({
  direction,
  symbol,
  onDone,
}: {
  direction: "receivable" | "payable";
  symbol: string | null;
  onDone: () => void;
}) {
  const [state, action, pending] = useActionState(createDebtAction, initialState);
  const receivable = direction === "receivable";

  if (state.message && !state.error) {
    return (
      <div className="space-y-4">
        <FormMessage type="success">{state.message}</FormMessage>
        <Button type="button" block onClick={onDone}>
          Done
        </Button>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="direction" value={direction} />

      <Field
        label={receivable ? "Who owes you?" : "Who do you owe?"}
        htmlFor="debt-party"
      >
        <Input
          id="debt-party"
          name="party_name"
          required
          maxLength={160}
          placeholder={receivable ? "e.g. Ada Okoye" : "e.g. Main Market Wholesale"}
          autoComplete="off"
          autoFocus
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="How much?"
          htmlFor="debt-amount"
          hint={receivable ? "The full amount owed" : "The full amount to pay"}
        >
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-faint">
              {symbol ?? ""}
            </span>
            <Input
              id="debt-amount"
              name="amount"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              required
              placeholder="0.00"
              className="tnum h-12 pl-8 font-semibold"
            />
          </div>
        </Field>

        <Field label="When is it due?" htmlFor="debt-due" hint="Optional">
          <Input id="debt-due" name="due_date" type="date" />
        </Field>
      </div>

      <Field
        label="Phone number"
        htmlFor="debt-phone"
        hint={receivable ? "For one-tap WhatsApp reminders" : "Optional"}
      >
        <Input
          id="debt-phone"
          name="party_phone"
          type="tel"
          maxLength={40}
          placeholder="e.g. 0803 123 4567"
          autoComplete="off"
        />
      </Field>

      <Field label="Note" htmlFor="debt-notes" hint="Optional">
        <Textarea
          id="debt-notes"
          name="notes"
          maxLength={300}
          className="min-h-16"
          placeholder="e.g. Balance from 20 bags of cement"
        />
      </Field>

      {state.error && <FormMessage>{state.error}</FormMessage>}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          {pending ? "Saving…" : "Save debt"}
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Record a payment against a debt
// ---------------------------------------------------------------------------
export function PayDebtButton({
  debt,
  symbol,
  methods,
}: {
  debt: {
    id: string;
    party_name: string;
    balance: number;
    direction: "receivable" | "payable";
  };
  symbol: string | null;
  methods: DebtMethod[];
}) {
  const [open, setOpen] = useState(false);
  const money = (value: number) => formatMoney(value, { symbol });
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-strong bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-2"
        title="Record a payment"
      >
        <Wallet className="size-3.5" />
        Record payment
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={
          debt.direction === "receivable"
            ? `Payment from ${debt.party_name}`
            : `Payment to ${debt.party_name}`
        }
        description={`Balance: ${money(debt.balance)}`}
      >
        <PayDebtForm
          debt={debt}
          symbol={symbol}
          methods={methods}
          onDone={() => setOpen(false)}
        />
      </Modal>
    </>
  );
}

function PayDebtForm({
  debt,
  symbol,
  methods,
  onDone,
}: {
  debt: {
    id: string;
    party_name: string;
    balance: number;
    direction: "receivable" | "payable";
  };
  symbol: string | null;
  methods: DebtMethod[];
  onDone: () => void;
}) {
  const [state, action, pending] = useActionState(payDebtAction, initialState);
  const [amount, setAmount] = useState(String(Math.round(debt.balance * 100) / 100));
  const [methodId, setMethodId] = useState(methods[0]?.id ?? "cash");
  const chosen = methods.find((m) => m.id === methodId) ?? methods[0] ?? FALLBACK_METHODS[0];
  const money = (value: number) => formatMoney(value, { symbol });

  if (state.message && !state.error) {
    return (
      <div className="space-y-4">
        <FormMessage type="success">{state.message}</FormMessage>
        <Button type="button" block onClick={onDone}>
          Done
        </Button>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="debt_id" value={debt.id} />
      <input type="hidden" name="method_kind" value={chosen.kind} />
      <input type="hidden" name="method_name" value={chosen.name} />

      <Field
        label="How much was paid?"
        htmlFor="debt-payment-amount"
        hint={`Balance ${money(debt.balance)}`}
      >
        <div className="relative">
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-faint">
            {symbol ?? ""}
          </span>
          <Input
            id="debt-payment-amount"
            name="amount"
            type="number"
            inputMode="decimal"
            min="0.01"
            max={debt.balance}
            step="0.01"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="tnum h-12 pl-8 text-lg font-semibold"
            autoFocus
          />
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setAmount(String(Math.round(debt.balance * 100) / 100))}
            className="rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-semibold text-muted transition-colors hover:border-border-strong hover:text-ink"
          >
            Full {money(debt.balance)}
          </button>
          <button
            type="button"
            onClick={() => setAmount(String(Math.round((debt.balance / 2) * 100) / 100))}
            className="rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-semibold text-muted transition-colors hover:border-border-strong hover:text-ink"
          >
            Half {money(Math.round((debt.balance / 2) * 100) / 100)}
          </button>
        </div>
      </Field>

      <div>
        <p className="mb-1.5 text-sm font-medium">How was it paid?</p>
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

      <Field label="Note" htmlFor="debt-pay-note" hint="Optional">
        <Input
          id="debt-pay-note"
          name="note"
          maxLength={300}
          placeholder="e.g. Bank transfer, ref 2041"
          autoComplete="off"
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

// ---------------------------------------------------------------------------
// Add a phone number or due date to an existing debt
// ---------------------------------------------------------------------------
export function EditDebtButton({
  debt,
}: {
  debt: {
    id: string;
    party_name: string;
    party_phone: string | null;
    due_date: string | null;
    notes: string | null;
  };
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-10 items-center rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-muted transition-colors hover:border-border-strong hover:text-ink"
      >
        {debt.party_phone ? "Edit details" : "Add phone / due date"}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Details - ${debt.party_name}`}
        description="Add a phone number to send a WhatsApp reminder, or set a due date to track what is overdue."
        size="sm"
      >
        <EditDebtForm debt={debt} onDone={() => setOpen(false)} />
      </Modal>
    </>
  );
}

function EditDebtForm({
  debt,
  onDone,
}: {
  debt: {
    id: string;
    party_name: string;
    party_phone: string | null;
    due_date: string | null;
    notes: string | null;
  };
  onDone: () => void;
}) {
  const [state, action, pending] = useActionState(updateDebtDetailsAction, initialState);

  if (state.message && !state.error) {
    return (
      <div className="space-y-4">
        <FormMessage type="success">{state.message}</FormMessage>
        <Button type="button" block onClick={onDone}>
          Done
        </Button>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="debt_id" value={debt.id} />
      <Field label="Phone number" htmlFor="edit-debt-phone" hint="For WhatsApp reminders">
        <Input
          id="edit-debt-phone"
          name="party_phone"
          type="tel"
          maxLength={40}
          defaultValue={debt.party_phone ?? ""}
          placeholder="e.g. 0803 123 4567"
        />
      </Field>
      <Field label="Due date" htmlFor="edit-debt-due" hint="Optional">
        <Input
          id="edit-debt-due"
          name="due_date"
          type="date"
          defaultValue={debt.due_date ? debt.due_date.slice(0, 10) : ""}
        />
      </Field>
      <Field label="Note" htmlFor="edit-debt-notes" hint="Optional">
        <Textarea
          id="edit-debt-notes"
          name="notes"
          maxLength={300}
          defaultValue={debt.notes ?? ""}
          className="min-h-16"
        />
      </Field>
      {state.error && <FormMessage>{state.error}</FormMessage>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          {pending ? "Saving…" : "Save details"}
        </Button>
      </div>
    </form>
  );
}

export function RemindButton({ href, disabled }: { href: string | null; disabled?: boolean }) {
  if (!href || disabled) {
    return (
      <span
        className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3 text-xs font-semibold text-faint"
        title="Add a phone number to remind them"
      >
        <MessageCircle className="size-3.5" aria-hidden />
        No phone
      </span>
    );
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-accent/30 bg-accent-soft px-3 text-xs font-semibold text-accent-ink transition-colors hover:bg-accent hover:text-white"
      title="Send a polite WhatsApp reminder"
    >
      <MessageCircle className="size-3.5" aria-hidden />
      Remind
    </a>
  );
}
