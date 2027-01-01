"use client";

import { ArrowDown, ArrowUp, LayoutGrid, Sliders } from "lucide-react";
import { useActionState, useState } from "react";
import {
  updateDashboardCardsAction,
  updateModulesAction,
  type SettingsState,
} from "@/actions/settings";
import { DEFAULT_DASHBOARD_CARDS, type ModuleSettings } from "@/lib/types";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardPad } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/form";

const initialState: SettingsState = {};

const MODULES: Array<{ key: keyof ModuleSettings; name: string; description: string; locked?: boolean }> = [
  { key: "dashboard", name: "Dashboard", description: "Your daily overview - always on.", locked: true },
  { key: "sales", name: "Sales", description: "Record receipts, take payments and send them on WhatsApp." },
  { key: "expenses", name: "Expenses", description: "Running costs and repeating bills." },
  { key: "inventory", name: "Inventory", description: "Products, stock counts and restocking." },
  { key: "debts", name: "Debts", description: "Money owed to you and money you owe." },
  { key: "reports", name: "Reports", description: "Profit, cash flow, best sellers and exports." },
];

const CARD_INFO: Record<string, { label: string; description: string; module?: keyof ModuleSettings }> = {
  sales: { label: "Sales", description: "Sales total, receipt count and average sale", module: "sales" },
  grossProfit: { label: "Gross profit", description: "Sales minus what the goods cost you (managers only)" },
  netProfit: { label: "Net profit", description: "Gross profit minus expenses (managers only)" },
  cashReceived: { label: "Cash received", description: "Money that actually landed" },
  expenses: { label: "Expenses", description: "Running costs this period (managers only)", module: "expenses" },
  owedToMe: { label: "Money owed to me", description: "Outstanding customer balances and overdue", module: "debts" },
  iOwe: { label: "Money I owe", description: "Outstanding supplier balances and overdue", module: "debts" },
  lowStock: { label: "Low stock", description: "Items at or below their alert level", module: "inventory" },
};

export function ModulesForm({
  modules,
  canEdit,
}: {
  modules: ModuleSettings;
  canEdit: boolean;
}) {
  const [state, action, pending] = useActionState(updateModulesAction, initialState);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {!canEdit && (
        <FormMessage type="info">
          Only the business owner can switch modules on or off.
        </FormMessage>
      )}
      <Card>
        <CardPad className="space-y-4">
          <CardHeader
            title="Modules"
            description="Switch off parts of BizLedger you do not use. They disappear from the menu; your records stay safe."
          />
          <form action={action} className="space-y-3">
            {MODULES.map((module) => {
              const on = module.locked ? true : modules[module.key] !== false;
              return (
                <label
                  key={module.key}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors",
                    on ? "border-border-strong bg-surface" : "border-border bg-surface-2",
                    !canEdit && "cursor-default",
                  )}
                >
                  <input
                    type="checkbox"
                    name={`module_${module.key}`}
                    defaultChecked={on}
                    disabled={!canEdit || module.locked}
                    className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]"
                  />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                      <Sliders className="size-3.5 text-muted" aria-hidden />
                      {module.name}
                      {module.locked && <span className="text-xs font-normal text-faint">Required</span>}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                      {module.description}
                    </span>
                  </span>
                </label>
              );
            })}

            {state.error && <FormMessage>{state.error}</FormMessage>}
            {state.message && !state.error && (
              <FormMessage type="success">{state.message}</FormMessage>
            )}

            {canEdit && (
              <div className="flex justify-end pt-1">
                <Button type="submit" loading={pending}>
                  {pending ? "Saving…" : "Save modules"}
                </Button>
              </div>
            )}
          </form>
        </CardPad>
      </Card>
    </div>
  );
}

export function DashboardCardsForm({
  cards,
  modules,
  canEdit,
}: {
  cards: string[];
  modules: ModuleSettings;
  canEdit: boolean;
}) {
  const [state, action, pending] = useActionState(updateDashboardCardsAction, initialState);
  const initial = (cards.length > 0 ? cards : [...DEFAULT_DASHBOARD_CARDS]).filter((key) =>
    (DEFAULT_DASHBOARD_CARDS as readonly string[]).includes(key),
  );
  const [selected, setSelected] = useState<string[]>(initial);

  function toggle(key: string) {
    setSelected((current) =>
      current.includes(key) ? current.filter((k) => k !== key) : [...current, key],
    );
  }

  function move(key: string, delta: -1 | 1) {
    setSelected((current) => {
      const index = current.indexOf(key);
      const next = index + delta;
      if (index < 0 || next < 0 || next >= current.length) return current;
      const copy = [...current];
      [copy[index], copy[next]] = [copy[next], copy[index]];
      return copy;
    });
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {!canEdit && (
        <FormMessage type="info">
          Only the business owner can choose which cards appear on the dashboard.
        </FormMessage>
      )}
      <Card>
        <CardPad className="space-y-4">
          <CardHeader
            title="Dashboard cards"
            description="Pick the numbers you want to see first, and move them up or down."
          />
          <form action={action} className="space-y-3">
            {selected.map((key) => (
              <input type="hidden" key={key} name="cards" value={key} />
            ))}

            <ul className="space-y-2">
              {DEFAULT_DASHBOARD_CARDS.map((key) => {
                const info = CARD_INFO[key];
                const checked = selected.includes(key);
                const order = selected.indexOf(key);
                const moduleOff = info.module ? modules[info.module] === false : false;
                return (
                  <li
                    key={key}
                    className={cn(
                      "flex items-center gap-3 rounded-xl border p-3 transition-colors",
                      checked ? "border-border-strong bg-surface" : "border-border bg-surface-2",
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!canEdit}
                      onChange={() => toggle(key)}
                      aria-label={`Show ${info.label} card`}
                      className="size-4 shrink-0 accent-[var(--accent)]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                        <LayoutGrid className="size-3.5 text-muted" aria-hidden />
                        {info.label}
                        {moduleOff && (
                          <span className="text-[11px] font-medium text-faint">
                            (menu module off)
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted">
                        {info.description}
                      </p>
                    </div>
                    {checked && canEdit && (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => move(key, -1)}
                          disabled={order <= 0}
                          aria-label={`Move ${info.label} up`}
                          className="flex size-9 items-center justify-center rounded-lg border border-border bg-surface text-muted transition-colors hover:text-ink disabled:opacity-40"
                        >
                          <ArrowUp className="size-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => move(key, 1)}
                          disabled={order >= selected.length - 1}
                          aria-label={`Move ${info.label} down`}
                          className="flex size-9 items-center justify-center rounded-lg border border-border bg-surface text-muted transition-colors hover:text-ink disabled:opacity-40"
                        >
                          <ArrowDown className="size-4" />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            {state.error && <FormMessage>{state.error}</FormMessage>}
            {state.message && !state.error && (
              <FormMessage type="success">{state.message}</FormMessage>
            )}

            {canEdit && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <p className="text-xs text-faint">Keep at least one card.</p>
                <Button type="submit" loading={pending} disabled={selected.length === 0}>
                  {pending ? "Saving…" : "Save dashboard cards"}
                </Button>
              </div>
            )}
          </form>
        </CardPad>
      </Card>
    </div>
  );
}
