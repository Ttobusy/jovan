"use client";

import { Archive, Pencil, Plus, RotateCcw } from "lucide-react";
import { useActionState, useState, type ReactNode } from "react";
import {
  createCategoryAction,
  createPaymentMethodAction,
  createUnitAction,
  renameCategoryAction,
  renamePaymentMethodAction,
  renameUnitAction,
  toggleCategoryAction,
  togglePaymentMethodAction,
  type SettingsState,
} from "@/actions/settings";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardPad } from "@/components/ui/card";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";

const initialState: SettingsState = {};

type BareAction = (formData: FormData) => Promise<SettingsState>;

function ActionForm({
  action,
  children,
  submitLabel,
  className,
  compact = false,
  icon,
}: {
  action: BareAction;
  children: ReactNode;
  submitLabel: string;
  className?: string;
  compact?: boolean;
  icon?: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(
    async (_prev: SettingsState, formData: FormData) => action(formData),
    initialState,
  );
  return (
    <form action={formAction} className={cn("space-y-2.5", className)}>
      {children}
      {state.error && <FormMessage>{state.error}</FormMessage>}
      {state.message && !state.error && (
        <FormMessage type="success">{state.message}</FormMessage>
      )}
      <Button
        type="submit"
        size={compact ? "sm" : "md"}
        loading={pending}
        variant={compact ? "secondary" : "primary"}
      >
        {icon}
        {pending ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}

export interface CategoryItem {
  id: string;
  name: string;
  kind: string;
  archived: boolean;
}
export interface UnitItem {
  id: string;
  name: string;
}
export interface MethodItem {
  id: string;
  name: string;
  kind: string;
  enabled: boolean;
}

const KIND_LABELS: Record<string, string> = {
  expense: "Expense",
  sale: "Sale",
  product: "Product",
  cash: "Cash",
  transfer: "Transfer",
  pos: "POS",
  card: "Card",
  credit: "Credit",
  other: "Other",
};

const METHOD_KINDS = ["cash", "transfer", "pos", "card", "credit", "other"];

function RenameInline({
  action,
  id,
  currentName,
  label,
}: {
  action: BareAction;
  id: string;
  currentName: string;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Rename ${currentName}`}
        className="inline-flex size-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink"
        title="Rename"
      >
        <Pencil className="size-3.5" />
      </button>
    );
  }
  return (
    <ActionForm
      action={action}
      submitLabel="Save"
      compact
      className="w-full max-w-sm"
    >
      <input type="hidden" name="id" value={id} />
      <div className="flex items-center gap-2">
        <Input
          name="name"
          defaultValue={currentName}
          required
          maxLength={80}
          aria-label={label}
          size="sm"
          autoFocus
        />
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </ActionForm>
  );
}

export function CatalogueEditor({
  categories,
  units,
  methods,
  canEdit,
}: {
  categories: CategoryItem[];
  units: UnitItem[];
  methods: MethodItem[];
  canEdit: boolean;
}) {
  const sortedCategories = [...categories].sort((a, b) =>
    a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind.localeCompare(b.kind),
  );

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {!canEdit && (
        <FormMessage type="info">
          Only the business owner can add, rename or archive catalogue items.
        </FormMessage>
      )}

      <Card>
        <CardPad className="space-y-4">
          <CardHeader
            title="Categories"
            description="Used to group expenses, sales and products. Archiving hides a category from new records but keeps it on old ones."
          />

          {canEdit && (
            <ActionForm
              action={createCategoryAction}
              submitLabel="Add category"
              icon={<Plus className="size-4" />}
              className="rounded-xl border border-border bg-surface-2 p-3.5"
            >
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  name="name"
                  required
                  maxLength={80}
                  placeholder="e.g. Transport"
                  aria-label="New category name"
                  className="flex-1"
                />
                <Select name="kind" defaultValue="expense" aria-label="Category type" className="sm:w-40">
                  <option value="expense">Expense</option>
                  <option value="product">Product</option>
                  <option value="sale">Sale</option>
                </Select>
              </div>
            </ActionForm>
          )}

          <ul className="divide-y divide-border rounded-xl border border-border">
            {sortedCategories.length === 0 && (
              <li className="px-3.5 py-4 text-sm text-muted">No categories yet.</li>
            )}
            {sortedCategories.map((category) => (
              <li key={category.id} className="space-y-2 px-3.5 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn("min-w-0 flex-1 text-sm font-medium", category.archived && "text-muted line-through")}>
                    {category.name}
                  </span>
                  <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted">
                    {KIND_LABELS[category.kind] ?? category.kind}
                  </span>
                  {category.archived && (
                    <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning">
                      Archived
                    </span>
                  )}
                  {canEdit && (
                    <div className="flex items-center gap-1">
                      <RenameInline
                        action={renameCategoryAction}
                        id={category.id}
                        currentName={category.name}
                        label={`Rename ${category.name}`}
                      />
                      <ActionForm
                        action={toggleCategoryAction}
                        submitLabel={category.archived ? "Restore" : "Archive"}
                        compact
                        className="inline-block"
                      >
                        <input type="hidden" name="id" value={category.id} />
                        <input type="hidden" name="archived" value={category.archived ? "false" : "true"} />
                      </ActionForm>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </CardPad>
      </Card>

      <Card>
        <CardPad className="space-y-4">
          <CardHeader
            title="Units"
            description="How you count items, like piece, kg, bottle or hour."
          />

          {canEdit && (
            <ActionForm
              action={createUnitAction}
              submitLabel="Add unit"
              icon={<Plus className="size-4" />}
              className="rounded-xl border border-border bg-surface-2 p-3.5"
            >
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  name="name"
                  required
                  maxLength={40}
                  placeholder="e.g. piece, kg, hour"
                  aria-label="New unit name"
                  className="flex-1"
                />
              </div>
            </ActionForm>
          )}

          <ul className="divide-y divide-border rounded-xl border border-border">
            {units.length === 0 && (
              <li className="px-3.5 py-4 text-sm text-muted">No units yet.</li>
            )}
            {units.map((unit) => (
              <li key={unit.id} className="flex flex-wrap items-center gap-2 px-3.5 py-3">
                <span className="min-w-0 flex-1 text-sm font-medium">{unit.name}</span>
                {canEdit && (
                  <RenameInline
                    action={renameUnitAction}
                    id={unit.id}
                    currentName={unit.name}
                    label={`Rename ${unit.name}`}
                  />
                )}
              </li>
            ))}
          </ul>
        </CardPad>
      </Card>

      <Card>
        <CardPad className="space-y-4">
          <CardHeader
            title="Payment methods"
            description="How customers pay at the till. Turn one off to hide it on the sale screen; past sales keep their method."
          />

          {canEdit && (
            <ActionForm
              action={createPaymentMethodAction}
              submitLabel="Add payment method"
              icon={<Plus className="size-4" />}
              className="rounded-xl border border-border bg-surface-2 p-3.5"
            >
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  name="name"
                  required
                  maxLength={40}
                  placeholder="e.g. Bank transfer"
                  aria-label="New payment method name"
                  className="flex-1"
                />
                <Select name="kind" defaultValue="cash" aria-label="Payment type" className="sm:w-40">
                  {METHOD_KINDS.filter((k) => k !== "credit").map((kind) => (
                    <option key={kind} value={kind}>
                      {KIND_LABELS[kind]}
                    </option>
                  ))}
                </Select>
              </div>
            </ActionForm>
          )}

          <ul className="divide-y divide-border rounded-xl border border-border">
            {methods.length === 0 && (
              <li className="px-3.5 py-4 text-sm text-muted">No payment methods yet.</li>
            )}
            {methods.map((method) => (
              <li key={method.id} className="space-y-2 px-3.5 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn("min-w-0 flex-1 text-sm font-medium", !method.enabled && "text-muted")}>
                    {method.name}
                  </span>
                  <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted">
                    {KIND_LABELS[method.kind] ?? method.kind}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      method.enabled
                        ? "bg-positive-soft text-positive"
                        : "bg-warning-soft text-warning",
                    )}
                  >
                    {method.enabled ? "On" : "Off"}
                  </span>
                  {canEdit && (
                    <div className="flex flex-wrap items-center gap-1">
                      <RenameInline
                        action={renamePaymentMethodAction}
                        id={method.id}
                        currentName={method.name}
                        label={`Rename ${method.name}`}
                      />
                      {method.kind === "credit" ? (
                        <span className="text-xs text-faint">
                          Credit works through “Pay later” on a sale
                        </span>
                      ) : (
                        <ActionForm
                          action={togglePaymentMethodAction}
                          submitLabel={method.enabled ? "Turn off" : "Turn on"}
                          compact
                          className="inline-block"
                        >
                          <input type="hidden" name="id" value={method.id} />
                          <input type="hidden" name="enabled" value={method.enabled ? "false" : "true"} />
                          <input type="hidden" name="kind" value={method.kind} />
                        </ActionForm>
                      )}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </CardPad>
      </Card>
    </div>
  );
}
