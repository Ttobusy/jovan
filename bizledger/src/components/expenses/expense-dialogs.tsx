"use client";

import { CalendarClock, ImagePlus, Receipt, Trash2 } from "lucide-react";
import { useActionState, useState, type ChangeEvent } from "react";
import {
  createExpenseAction,
  voidExpenseAction,
  type ExpenseState,
} from "@/actions/expenses";
import { formatMoney, formatShortDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";

const initialState: ExpenseState = {};

export interface ExpenseCategoryOption {
  id: string;
  name: string;
  archived?: boolean;
}

const RECURRENCES = [
  { value: "none", label: "One-off" },
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
  { value: "monthly", label: "Every month" },
  { value: "yearly", label: "Every year" },
] as const;

// ---------------------------------------------------------------------------
// Add an expense
// ---------------------------------------------------------------------------
export function AddExpenseButton({
  categories,
  businessId,
  symbol,
  defaultDate,
}: {
  categories: ExpenseCategoryOption[];
  businessId: string;
  symbol: string | null;
  defaultDate: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <Receipt className="size-4" />
        Add expense
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Record an expense"
        description="Only running costs go here. Buying stock for resale belongs in Inventory."
        size="lg"
      >
        <AddExpenseForm
          categories={categories}
          businessId={businessId}
          symbol={symbol}
          defaultDate={defaultDate}
          onDone={() => setOpen(false)}
        />
      </Modal>
    </>
  );
}

function AddExpenseForm({
  categories,
  businessId,
  symbol,
  defaultDate,
  onDone,
}: {
  categories: ExpenseCategoryOption[];
  businessId: string;
  symbol: string | null;
  defaultDate: string;
  onDone: () => void;
}) {
  const [state, action, pending] = useActionState(createExpenseAction, initialState);
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [description, setDescription] = useState("");
  const [spentAt, setSpentAt] = useState(defaultDate);
  const [recurrence, setRecurrence] = useState("none");
  const [paidBy, setPaidBy] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  async function onPhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setPhotoUrl("");
    setPreview(null);
    setPhotoError(null);
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setPhotoError("Choose a photo (JPG, PNG or WebP).");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setPhotoError("That photo is over 4 MB. Choose a smaller one, or save without it.");
      return;
    }

    setPhotoBusy(true);
    try {
      const supabase = createClient();
      const ext =
        file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = `receipts/${businessId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("receipts").upload(path, file, {
        contentType: file.type,
        upsert: false,
      });
      if (error) throw error;
      const { data } = supabase.storage.from("receipts").getPublicUrl(path);
      setPhotoUrl(data.publicUrl);
      setPreview(URL.createObjectURL(file));
    } catch {
      setPhotoError(
        "The receipt photo could not be uploaded yet - the receipts storage folder may not be set up. You can still save the expense without a photo.",
      );
    } finally {
      setPhotoBusy(false);
    }
  }

  if (state.message && !state.error) {
    return (
      <div className="space-y-4">
        <FormMessage type="success">
          {state.message}
          {photoUrl ? " Receipt photo attached." : ""}
        </FormMessage>
        <Button type="button" block onClick={onDone}>
          Done
        </Button>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="receipt_url" value={photoUrl} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="How much did you spend?" htmlFor="expense-amount">
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-faint">
              {symbol ?? ""}
            </span>
            <Input
              id="expense-amount"
              name="amount"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="tnum h-12 pl-8 font-semibold"
              autoFocus
            />
          </div>
        </Field>

        <Field label="Which day?" htmlFor="expense-date">
          <Input
            id="expense-date"
            name="spent_at"
            type="date"
            required
            value={spentAt}
            onChange={(e) => setSpentAt(e.target.value)}
          />
        </Field>
      </div>

      <Field label="Category" htmlFor="expense-category" hint="Optional">
        <Select
          id="expense-category"
          name="category_id"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
        >
          <option value="">No category</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
              {category.archived ? " (archived)" : ""}
            </option>
          ))}
        </Select>
      </Field>

      <Field label="What was it for?" htmlFor="expense-description" hint="Optional">
        <Input
          id="expense-description"
          name="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="e.g. Diesel for the generator"
          maxLength={300}
          autoComplete="off"
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Who paid?" htmlFor="expense-paid-by" hint="Optional">
          <Input
            id="expense-paid-by"
            name="paid_by"
            value={paidBy}
            onChange={(e) => setPaidBy(e.target.value)}
            placeholder="e.g. Cash till, Ada"
            maxLength={80}
            autoComplete="off"
          />
        </Field>

        <Field
          label="Does it repeat?"
          htmlFor="expense-recurrence"
          hint="We will remind you when it is due again"
        >
          <Select
            id="expense-recurrence"
            name="recurrence"
            value={recurrence}
            onChange={(e) => setRecurrence(e.target.value)}
          >
            {RECURRENCES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="rounded-xl border border-dashed border-border-strong bg-surface-2 p-3.5">
        <p className="mb-2 text-sm font-medium">Receipt photo (optional, up to 4 MB)</p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-border-strong bg-surface px-3.5 text-sm font-semibold text-ink transition-colors hover:bg-surface-2">
            <ImagePlus className="size-4" />
            {photoBusy ? "Uploading…" : "Choose photo"}
            <input
              type="file"
              accept="image/*"
              onChange={onPhotoChange}
              disabled={photoBusy}
              className="sr-only"
            />
          </label>
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={preview}
              alt="Receipt preview"
              className="size-14 rounded-lg border border-border object-cover"
            />
          )}
          {preview && !photoBusy && (
            <button
              type="button"
              onClick={() => {
                setPhotoUrl("");
                setPreview(null);
              }}
              className="text-xs font-semibold text-negative hover:underline"
            >
              Remove
            </button>
          )}
        </div>
        {photoError && (
          <p role="status" className="mt-2 text-xs leading-relaxed text-warning">
            {photoError}
          </p>
        )}
      </div>

      {state.error && <FormMessage>{state.error}</FormMessage>}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={pending || photoBusy}>
          {pending ? "Saving…" : "Save expense"}
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Record the next occurrence of a recurring expense
// ---------------------------------------------------------------------------
export function RecordUpcomingButton({
  expense,
  symbol,
}: {
  expense: {
    amount: number;
    category_id: string | null;
    description: string | null;
    recurrence: string;
    paid_by: string | null;
    spent_at: string;
  };
  symbol: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(createExpenseAction, initialState);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-10 items-center rounded-xl border border-border-strong bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-2"
      >
        Record now
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Record this expense again?"
        description="We will copy the same amount, category and repeat setting, and move the next due date forward."
        size="sm"
      >
        {state.message && !state.error ? (
          <div className="space-y-4">
            <FormMessage type="success">{state.message}</FormMessage>
            <Button type="button" block onClick={() => setOpen(false)}>
              Done
            </Button>
          </div>
        ) : (
          <form action={action} className="space-y-4">
            <input type="hidden" name="amount" value={expense.amount} />
            <input type="hidden" name="category_id" value={expense.category_id ?? ""} />
            <input type="hidden" name="description" value={expense.description ?? ""} />
            <input type="hidden" name="recurrence" value={expense.recurrence} />
            <input type="hidden" name="paid_by" value={expense.paid_by ?? ""} />
            <input type="hidden" name="spent_at" value={expense.spent_at} />

            <dl className="space-y-1.5 rounded-xl bg-surface-2 p-3.5 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Amount</dt>
                <dd className="tnum font-semibold">
                  {formatMoney(expense.amount, { symbol })}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">For</dt>
                <dd className="truncate font-medium">
                  {expense.description || "Same as last time"}
                </dd>
              </div>
              {RECURRENCES.find((r) => r.value === expense.recurrence) && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Repeats</dt>
                  <dd>
                    {RECURRENCES.find((r) => r.value === expense.recurrence)?.label}
                  </dd>
                </div>
              )}
            </dl>

            {state.error && <FormMessage>{state.error}</FormMessage>}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={pending}>
                {pending ? "Saving…" : "Record now"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}

// ---------------------------------------------------------------------------
// Void an expense (never delete)
// ---------------------------------------------------------------------------
export function VoidExpenseButton({
  expenseId,
  label,
}: {
  expenseId: string;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(voidExpenseAction, initialState);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Void ${label}`}
        className="inline-flex size-10 items-center justify-center rounded-xl text-muted transition-colors hover:bg-negative-soft hover:text-negative"
        title="Void this expense"
      >
        <Trash2 className="size-4" />
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Void this expense?"
        description="Records are never deleted - it stays on file marked as void and stops counting in your reports."
        size="sm"
      >
        {state.message && !state.error ? (
          <div className="space-y-4">
            <FormMessage type="success">{state.message}</FormMessage>
            <Button type="button" block onClick={() => setOpen(false)}>
              Done
            </Button>
          </div>
        ) : (
          <form action={action} className="space-y-4">
            <input type="hidden" name="expense_id" value={expenseId} />
            <Field label="Why are you voiding it?" htmlFor="void-expense-reason">
              <Textarea
                id="void-expense-reason"
                name="reason"
                required
                minLength={3}
                maxLength={300}
                placeholder="e.g. Entered by mistake, or it was refunded"
              />
            </Field>
            {state.error && <FormMessage>{state.error}</FormMessage>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                Keep expense
              </Button>
              <Button type="submit" variant="danger" loading={pending}>
                {pending ? "Voiding…" : "Void expense"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}

export function RecurrenceBadge({ recurrence, nextDueAt }: { recurrence: string; nextDueAt: string | null }) {
  if (recurrence === "none") return null;
  const label = RECURRENCES.find((r) => r.value === recurrence)?.label ?? recurrence;
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-accent/25 bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-ink">
      <CalendarClock className="size-3" aria-hidden />
      {label}
      {nextDueAt ? ` · next ${formatShortDate(nextDueAt)}` : ""}
    </span>
  );
}
