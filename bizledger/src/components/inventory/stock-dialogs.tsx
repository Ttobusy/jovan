"use client";

import { Archive, Plus, RotateCcw, SlidersHorizontal } from "lucide-react";
import { useActionState, useState } from "react";
import {
  adjustStockAction,
  restockAction,
  setProductActiveAction,
  type InventoryState,
} from "@/actions/inventory";
import { cn } from "@/lib/cn";
import { formatMoney, formatQty } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";

const initialState: InventoryState = {};

function money(value: number, currency: string, symbol: string | null) {
  return formatMoney(value, { currency, symbol });
}

// ---------------------------------------------------------------------------
// Restock
// ---------------------------------------------------------------------------
export function RestockButton({
  productId,
  productName,
  currentStock,
  currentCost,
  currency,
  symbol,
}: {
  productId: string;
  productName: string;
  currentStock: number;
  currentCost: number | null;
  currency: string;
  symbol: string | null;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus className="size-4" />
        Restock
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Restock ${productName}`}
        description={`In stock now: ${formatQty(currentStock)}`}
        size="md"
      >
        <RestockForm
          productId={productId}
          productName={productName}
          currentStock={currentStock}
          currentCost={currentCost}
          currency={currency}
          symbol={symbol}
          onDone={() => setOpen(false)}
        />
      </Modal>
    </>
  );
}

function RestockForm({
  productId,
  productName,
  currentStock,
  currentCost,
  currency,
  symbol,
  onDone,
}: {
  productId: string;
  productName: string;
  currentStock: number;
  currentCost: number | null;
  currency: string;
  symbol: string | null;
  onDone: () => void;
}) {
  const [state, action, pending] = useActionState(restockAction, initialState);
  const [qty, setQty] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [paid, setPaid] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [dueDate, setDueDate] = useState("");

  const qtyNum = Number(qty) > 0 ? Number(qty) : 0;
  const effectiveCost = unitCost.trim() !== "" ? (Number(unitCost) >= 0 ? Number(unitCost) : 0) : (currentCost ?? 0);
  const total = Math.round(qtyNum * effectiveCost * 100) / 100;
  const paidNum = paid.trim() === "" ? 0 : Math.max(0, Number(paid) || 0);
  const owed = Math.max(0, Math.round((total - Math.min(paidNum, total)) * 100) / 100);

  if (state.saved) {
    return (
      <div className="space-y-4">
        <FormMessage type="success">{state.message ?? "Stock updated."}</FormMessage>
        <Button type="button" block onClick={onDone}>
          Done
        </Button>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="product_id" value={productId} />

      <div className="rounded-xl bg-accent-soft px-3.5 py-3 text-sm leading-relaxed text-accent-ink">
        Buying stock is not an expense. It adds to what you have, and the cost shows up in your
        profit only when the item is sold. If you do not pay the supplier in full now, the unpaid
        part is saved under Debts.
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="How many are you adding?" htmlFor="restock-qty">
          <Input
            id="restock-qty"
            name="qty"
            type="number"
            inputMode="decimal"
            min="0.001"
            step="any"
            required
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            placeholder="e.g. 12"
            className="tnum"
            autoFocus
          />
        </Field>

        <Field
          label="Cost per unit"
          htmlFor="restock-cost"
          hint={
            currentCost !== null && unitCost.trim() === ""
              ? `Current: ${money(currentCost, currency, symbol)}`
              : undefined
          }
        >
          <Input
            id="restock-cost"
            name="unit_cost"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={unitCost}
            onChange={(e) => setUnitCost(e.target.value)}
            placeholder={
              currentCost !== null ? money(currentCost, currency, symbol) : "What you paid each"
            }
            className="tnum"
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="How much did you pay now?" htmlFor="restock-paid" hint="Leave 0 to owe it all">
          <Input
            id="restock-paid"
            name="paid_amount"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={paid}
            onChange={(e) => setPaid(e.target.value)}
            placeholder="0.00"
            className="tnum"
          />
          {total > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setPaid(String(total))}
                className="rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-semibold text-muted transition-colors hover:border-border-strong hover:text-ink"
              >
                Paid in full · {money(total, currency, symbol)}
              </button>
              <button
                type="button"
                onClick={() => setPaid("0")}
                className="rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-semibold text-muted transition-colors hover:border-border-strong hover:text-ink"
              >
                Pay supplier later
              </button>
            </div>
          )}
        </Field>

        <Field label="Supplier" htmlFor="restock-supplier" hint="Optional">
          <Input
            id="restock-supplier"
            name="supplier_name"
            value={supplierName}
            onChange={(e) => setSupplierName(e.target.value)}
            placeholder="e.g. Main Market Wholesale"
            maxLength={120}
            autoComplete="off"
          />
        </Field>
      </div>

      {owed > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="When will you pay the rest?" htmlFor="restock-due" hint="Optional">
            <Input
              id="restock-due"
              name="due_date"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </Field>
          <div className="flex items-end">
            <p className="rounded-xl bg-warning-soft px-3.5 py-2.5 text-xs leading-relaxed text-warning">
              {supplierName.trim() || "The supplier"} will be owed{" "}
              <strong className="tnum">{money(owed, currency, symbol)}</strong>. It is added to
              Debts → Money I owe.
            </p>
          </div>
        </div>
      )}

      <Field label="Note" htmlFor="restock-note" hint="Optional">
        <Input
          id="restock-note"
          name="notes"
          maxLength={300}
          placeholder="e.g. Invoice 2041, delivery Thursday"
          autoComplete="off"
        />
      </Field>

      {qtyNum > 0 && (
        <dl className="space-y-1.5 rounded-xl bg-surface-2 p-3.5 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Stock after this</dt>
            <dd className="tnum font-semibold">
              {formatQty(currentStock + qtyNum)} of {productName}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Purchase total</dt>
            <dd className="tnum font-semibold">{money(total, currency, symbol)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Paying now</dt>
            <dd className="tnum font-semibold">{money(Math.min(paidNum, total), currency, symbol)}</dd>
          </div>
          {owed > 0 && (
            <div className="flex justify-between gap-3 text-warning">
              <dt>Owed to supplier</dt>
              <dd className="tnum font-semibold">{money(owed, currency, symbol)}</dd>
            </div>
          )}
        </dl>
      )}

      {state.error && <FormMessage>{state.error}</FormMessage>}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          {pending ? "Adding stock…" : "Add stock"}
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Adjust stock
// ---------------------------------------------------------------------------
export function AdjustStockButton({
  productId,
  productName,
  currentStock,
  unitName,
}: {
  productId: string;
  productName: string;
  currentStock: number;
  unitName: string | null;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        <SlidersHorizontal className="size-4" />
        Adjust stock
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Adjust stock - ${productName}`}
        description={`In stock now: ${formatQty(currentStock)}${unitName ? ` ${unitName}` : ""}`}
      >
        <AdjustForm
          productId={productId}
          currentStock={currentStock}
          unitName={unitName}
          onDone={() => setOpen(false)}
        />
      </Modal>
    </>
  );
}

function AdjustForm({
  productId,
  currentStock,
  unitName,
  onDone,
}: {
  productId: string;
  currentStock: number;
  unitName: string | null;
  onDone: () => void;
}) {
  const [state, action, pending] = useActionState(adjustStockAction, initialState);
  const [direction, setDirection] = useState<"add" | "remove">("remove");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");

  const amountNum = Number(amount) > 0 ? Math.round(Number(amount) * 1000) / 1000 : 0;
  const delta = direction === "add" ? amountNum : -amountNum;
  const nextStock = Math.round((currentStock + delta) * 1000) / 1000;
  const invalid = nextStock < 0 || reason.trim().length < 3 || amountNum <= 0;

  if (state.saved) {
    return (
      <div className="space-y-4">
        <FormMessage type="success">{state.message ?? "Stock adjusted."}</FormMessage>
        <Button type="button" block onClick={onDone}>
          Done
        </Button>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="product_id" value={productId} />
      <input type="hidden" name="delta" value={delta} />

      <div>
        <p className="mb-1.5 text-sm font-medium">What happened?</p>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Adjustment direction">
          <button
            type="button"
            onClick={() => setDirection("add")}
            aria-pressed={direction === "add"}
            className={cn(
              "h-11 rounded-xl border text-sm font-semibold transition-colors",
              direction === "add"
                ? "border-accent bg-accent text-white"
                : "border-border-strong bg-surface text-ink hover:bg-surface-2",
            )}
          >
            Add to stock
          </button>
          <button
            type="button"
            onClick={() => setDirection("remove")}
            aria-pressed={direction === "remove"}
            className={cn(
              "h-11 rounded-xl border text-sm font-semibold transition-colors",
              direction === "remove"
                ? "border-accent bg-accent text-white"
                : "border-border-strong bg-surface text-ink hover:bg-surface-2",
            )}
          >
            Remove from stock
          </button>
        </div>
      </div>

      <Field label={`How many ${unitName ?? "units"}?`} htmlFor="adjust-amount">
        <Input
          id="adjust-amount"
          type="number"
          inputMode="decimal"
          min="0.001"
          step="any"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="e.g. 1"
          className="tnum"
          autoFocus
        />
      </Field>

      <Field
        label="Why?"
        htmlFor="adjust-reason"
        hint="Saved in the stock history"
        error={nextStock < 0 ? "That would make stock negative." : undefined}
      >
        <Textarea
          id="adjust-reason"
          name="reason"
          required
          minLength={3}
          maxLength={200}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. 2 damaged in the shop, 1 used for display"
          className="min-h-20"
        />
      </Field>

      {amountNum > 0 && nextStock >= 0 && (
        <p className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-sm">
          Stock goes from <strong className="tnum">{formatQty(currentStock)}</strong> to{" "}
          <strong className="tnum">{formatQty(nextStock)}</strong>.
        </p>
      )}

      {state.error && <FormMessage>{state.error}</FormMessage>}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={pending} disabled={invalid}>
          {pending ? "Saving…" : "Save adjustment"}
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Archive / restore
// ---------------------------------------------------------------------------
export function ArchiveProductButton({
  productId,
  productName,
  active,
}: {
  productId: string;
  productName: string;
  /** Current active state. The action flips it. */
  active: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {active ? (
        <Button
          type="button"
          variant="secondary"
          onClick={() => setOpen(true)}
          className="text-muted hover:text-negative"
        >
          <Archive className="size-4" />
          Archive
        </Button>
      ) : (
        <Button type="button" onClick={() => setOpen(true)}>
          <RotateCcw className="size-4" />
          Restore product
        </Button>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={active ? `Archive ${productName}?` : `Restore ${productName}?`}
        size="sm"
      >
        <ArchiveForm
          productId={productId}
          productName={productName}
          active={active}
          onDone={() => setOpen(false)}
        />
      </Modal>
    </>
  );
}

function ArchiveForm({
  productId,
  productName,
  active,
  onDone,
}: {
  productId: string;
  productName: string;
  active: boolean;
  onDone: () => void;
}) {
  const [state, action, pending] = useActionState(setProductActiveAction, initialState);

  if (state.saved) {
    return (
      <div className="space-y-4">
        <FormMessage type="success">{state.message ?? "Saved."}</FormMessage>
        <Button type="button" block onClick={onDone}>
          Done
        </Button>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="product_id" value={productId} />
      <input type="hidden" name="active" value={active ? "false" : "true"} />
      <p className="text-sm leading-relaxed text-muted">
        {active
          ? "Archiving hides it from the sale screen and product list. Past sales, receipts and reports keep it, and nothing is deleted. You can restore it any time."
          : "It will show up on the sale screen and product list again, with its price and stock history intact."}
      </p>
      {state.error && <FormMessage>{state.error}</FormMessage>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          {pending ? "Saving…" : active ? "Archive product" : "Restore product"}
        </Button>
      </div>
    </form>
  );
}
