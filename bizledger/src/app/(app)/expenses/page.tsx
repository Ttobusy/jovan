import { CalendarClock, Receipt, Search, Wallet } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { requireBusiness } from "@/lib/auth";
import {
  formatMoney,
  formatRelative,
  formatShortDate,
} from "@/lib/format";
import { can } from "@/lib/permissions";
import { dateOnly, resolveRange } from "@/lib/period";
import { allRows } from "@/lib/supabase/all-rows";
import { createClient } from "@/lib/supabase/server";
import { AccessDenied } from "@/components/ui/access";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardPad } from "@/components/ui/card";
import { ChipLink, ChipRow } from "@/components/ui/chips";
import { MiniStat } from "@/components/ui/stats";
import { EmptyState, ErrorState, PageHeader, PageSkeleton } from "@/components/ui/states";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { DateRangeChips } from "@/components/dashboard/date-range";
import {
  AddExpenseButton,
  RecurrenceBadge,
  RecordUpcomingButton,
  VoidExpenseButton,
  type ExpenseCategoryOption,
} from "@/components/expenses/expense-dialogs";

export const metadata = { title: "Expenses" };

const STATUS_FILTERS = [
  { key: "recorded", label: "Recorded" },
  { key: "void", label: "Voided" },
  { key: "all", label: "All" },
] as const;

type StatusKey = (typeof STATUS_FILTERS)[number]["key"];

interface ExpenseRow {
  id: string;
  category_id: string | null;
  category_name: string | null;
  amount: number;
  description: string | null;
  spent_at: string;
  recurrence: string;
  next_due_at: string | null;
  receipt_url: string | null;
  paid_by: string | null;
  status: string;
  void_reason: string | null;
}

const RECURRENCE_LABELS: Record<string, string> = {
  daily: "Every day",
  weekly: "Every week",
  monthly: "Every month",
  yearly: "Every year",
};

function hrefWith(
  params: Record<string, string | undefined>,
  changes: Record<string, string | undefined>,
): string {
  const sp = new URLSearchParams();
  for (const key of ["period", "from", "to", "status", "category", "q"]) {
    const value = params[key];
    if (value) sp.set(key, value);
  }
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined || value === "") sp.delete(key);
    else sp.set(key, value);
  }
  const qs = sp.toString();
  return qs ? `/expenses?${qs}` : "/expenses";
}

export default function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ExpensesContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ExpensesContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const { business, role } = await requireBusiness();

  if (!can(role, "expenses.view")) {
    return (
      <AccessDenied
        title="Expenses are for managers and the owner"
        description="Ask the business owner to give you the Manager role if you need to see running costs and profit."
      />
    );
  }
  if (business.modules?.expenses === false) {
    return (
      <AccessDenied
        title="Expenses is switched off"
        description="The business owner can turn Expenses back on in Settings → Dashboard & modules."
      />
    );
  }

  const canCreate = can(role, "expenses.create");
  const canVoid = can(role, "expenses.void");
  const range = resolveRange(params, "30d");
  const status: StatusKey = STATUS_FILTERS.some((s) => s.key === params.status)
    ? (params.status as StatusKey)
    : "recorded";
  const categoryFilter = params.category ?? "";
  const q = (params.q ?? "").trim().slice(0, 80);

  const supabase = await createClient();
  const [expensesResult, categoriesResult] = await Promise.all([
    allRows(supabase
      .from("expenses")
      .select(
        "id, category_id, category_name, amount, description, spent_at, recurrence, next_due_at, receipt_url, paid_by, status, void_reason",
      )
      .eq("business_id", business.id)
      .gte("spent_at", range.from)
      .lt("spent_at", range.to)
      .order("spent_at", { ascending: false })
      .order("id")),
    supabase
      .from("categories")
      .select("id, name, archived, kind")
      .eq("business_id", business.id)
      .eq("kind", "expense")
      .order("name", { ascending: true }),
  ]);

  if (expensesResult.error) {
    return (
      <ErrorState
        title="Could not load your expenses"
        description={expensesResult.error.message}
        action={
          <Button href="/expenses" variant="secondary">
            Try again
          </Button>
        }
      />
    );
  }

  const categories: ExpenseCategoryOption[] = (categoriesResult.data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    archived: Boolean(row.archived),
  }));
  const categoryNames = new Map(categories.map((c) => [c.id, c.name]));

  const everyRow: ExpenseRow[] = (expensesResult.data ?? []).map((row) => ({
    id: String(row.id),
    category_id: row.category_id === null ? null : String(row.category_id),
    category_name: row.category_name === null ? null : String(row.category_name),
    amount: Number(row.amount ?? 0),
    description: row.description === null ? null : String(row.description),
    spent_at: String(row.spent_at ?? ""),
    recurrence: String(row.recurrence ?? "none"),
    next_due_at: row.next_due_at === null ? null : String(row.next_due_at),
    receipt_url: row.receipt_url === null ? null : String(row.receipt_url),
    paid_by: row.paid_by === null ? null : String(row.paid_by),
    status: String(row.status ?? "recorded"),
    void_reason: row.void_reason === null ? null : String(row.void_reason),
  }));

  const term = q.toLowerCase();
  const rows = everyRow.filter((row) => {
    if (status === "recorded" && row.status !== "recorded") return false;
    if (status === "void" && row.status !== "void") return false;
    if (categoryFilter) {
      if (row.category_id !== categoryFilter) return false;
    }
    if (term) {
      const haystack = `${row.description ?? ""} ${row.category_name ?? ""} ${row.paid_by ?? ""}`.toLowerCase();
      if (!haystack.includes(term)) return false;
    }
    return true;
  });

  const recordedRows = rows.filter((r) => r.status === "recorded");
  const total = recordedRows.reduce((sum, r) => sum + r.amount, 0);
  const voidedCount = everyRow.filter((r) => r.status === "void").length;

  const now = new Date().getTime();
  const upcoming = everyRow
    .filter(
      (r) =>
        r.status === "recorded" &&
        r.recurrence !== "none" &&
        r.next_due_at &&
        new Date(r.next_due_at).getTime() > now - 7 * 86_400_000,
    )
    .sort((a, b) => new Date(a.next_due_at!).getTime() - new Date(b.next_due_at!).getTime())
    .slice(0, 5);

  const hasFilters = Boolean(q || categoryFilter || status !== "recorded" || params.period);
  const currency = business.currency;
  const symbol = business.currency_symbol ?? null;
  const money = (value: number) => formatMoney(value, { currency, symbol });

  return (
    <>
      <PageHeader
        title="Expenses"
        description="Everyday running costs like rent, transport, power and wages. Buying stock for resale is tracked in Inventory, not here."
        actions={
          canCreate ? (
            <AddExpenseButton
              categories={categories}
              businessId={business.id}
              symbol={symbol}
              defaultDate={dateOnly()}
            />
          ) : undefined
        }
      />

      <div className="mb-4">
        <DateRangeChips value={range.key} />
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <ChipRow label="Expense status">
          {STATUS_FILTERS.map((option) => (
            <ChipLink
              key={option.key}
              href={hrefWith(params, {
                status: option.key === "recorded" ? undefined : option.key,
              })}
              active={status === option.key}
            >
              {option.label}
            </ChipLink>
          ))}
        </ChipRow>

        <form action="/expenses" method="get" className="ml-auto flex min-w-0 basis-full items-center gap-2 sm:basis-auto">
          {params.period && <input type="hidden" name="period" value={params.period} />}
          {params.from && <input type="hidden" name="from" value={params.from} />}
          {params.to && <input type="hidden" name="to" value={params.to} />}
          {status !== "recorded" && <input type="hidden" name="status" value={status} />}

          {categories.length > 0 && (
            <select
              name="category"
              defaultValue={categoryFilter}
              aria-label="Filter by category"
              className="h-10 max-w-40 rounded-xl border border-border-strong bg-surface px-2.5 text-sm text-ink focus:border-accent focus:outline-none"
            >
              <option value="">All categories</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                  {category.archived ? " (archived)" : ""}
                </option>
              ))}
            </select>
          )}

          <div className="relative min-w-0 flex-1 sm:w-52">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint"
              aria-hidden
            />
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="What was it for?"
              aria-label="Search expenses"
              className="h-10 w-full rounded-xl border border-border-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            />
          </div>
          <Button type="submit" variant="secondary" size="sm">
            Filter
          </Button>
          {hasFilters && (
            <Link
              href="/expenses"
              className="inline-flex min-h-11 items-center px-1 text-sm font-semibold text-accent-ink hover:underline"
            >
              Clear
            </Link>
          )}
        </form>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat
          label="Spent in this view"
          value={money(total)}
          hint={range.label}
          tone="negative"
          icon={<Wallet className="size-4" />}
        />
        <MiniStat
          label="Expenses shown"
          value={String(rows.length)}
          hint={status === "void" ? "Voided records" : "Recorded and counted"}
          icon={<Receipt className="size-4" />}
        />
        <MiniStat
          label="Recurring bills"
          value={String(upcoming.length)}
          hint={upcoming.length > 0 ? "Coming up next" : "Nothing on repeat"}
          icon={<CalendarClock className="size-4" />}
        />
        <MiniStat
          label="Voided in range"
          value={String(voidedCount)}
          hint="Kept on file, not counted"
          tone={voidedCount > 0 ? "warning" : "positive"}
        />
      </div>

      {upcoming.length > 0 && (
        <Card className="mb-5">
          <CardPad className="pb-3">
            <CardHeader
              title="Coming up"
              description="Expenses that repeat. Record the next one with one tap when you pay it."
            />
          </CardPad>
          <ul className="divide-y divide-border border-t border-border">
            {upcoming.map((expense) => (
              <li
                key={expense.id}
                className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
                  <CalendarClock className="size-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">
                    {expense.description || expense.category_name || "Recurring expense"}
                  </p>
                  <p className="text-xs text-muted">
                    Due {formatShortDate(expense.next_due_at)} ·{" "}
                    {formatRelative(expense.next_due_at)} ·{" "}
                    {RECURRENCE_LABELS[expense.recurrence] ?? expense.recurrence}
                  </p>
                </div>
                <span className="tnum text-sm font-bold">{money(expense.amount)}</span>
                {canCreate && (
                  <RecordUpcomingButton
                    expense={{
                      amount: expense.amount,
                      category_id: expense.category_id,
                      description: expense.description,
                      recurrence: expense.recurrence,
                      paid_by: expense.paid_by,
                      spent_at:
                        expense.next_due_at && new Date(expense.next_due_at).getTime() > now
                          ? dateOnly(expense.next_due_at)
                          : dateOnly(),
                    }}
                    symbol={symbol}
                  />
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {rows.length === 0 ? (
        hasFilters ? (
          <EmptyState
            icon={<Search className="size-5" />}
            title="No expenses match those filters"
            description="Try another date range, category or search word."
            action={
              <Button href="/expenses" variant="secondary">
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<Wallet className="size-5" />}
            title="No expenses yet"
            description="Record rent, transport, utilities or wages here. Buying stock for resale is not an expense - add stock from Inventory instead."
            action={
              canCreate ? (
                <AddExpenseButton
                  categories={categories}
                  businessId={business.id}
                  symbol={symbol}
                  defaultDate={dateOnly()}
                />
              ) : undefined
            }
          />
        )
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <THead>
              <TH>When</TH>
              <TH>What it was for</TH>
              <TH>Category</TH>
              <TH>Paid by</TH>
              <TH align="right">Amount</TH>
              <TH>Repeat</TH>
              <TH align="right">Actions</TH>
            </THead>
            <tbody>
              {rows.slice(0, 300).map((expense) => {
                const voided = expense.status === "void";
                const receipt =
                  expense.receipt_url && /^https?:\/\/\S+$/i.test(expense.receipt_url)
                    ? expense.receipt_url
                    : null;
                return (
                  <TRow key={expense.id} className={voided ? "opacity-65" : undefined}>
                    <TD label="When" className="whitespace-nowrap text-muted">
                      <span title={expense.spent_at}>{formatRelative(expense.spent_at)}</span>
                      <span className="block text-xs text-faint">
                        {formatShortDate(expense.spent_at)}
                      </span>
                    </TD>
                    <TD label="What it was for">
                      <span className={voided ? "line-through" : "font-medium"}>
                        {expense.description ||
                          expense.category_name ||
                          (expense.category_id ? categoryNames.get(expense.category_id) : null) ||
                          "Expense"}
                      </span>
                      {voided && expense.void_reason && (
                        <span className="block text-xs text-negative">
                          Voided: {expense.void_reason}
                        </span>
                      )}
                    </TD>
                    <TD label="Category" className="text-muted">
                      {expense.category_name ??
                        (expense.category_id ? categoryNames.get(expense.category_id) : null) ??
                        "—"}
                    </TD>
                    <TD label="Paid by" className="text-muted">
                      {expense.paid_by ?? "—"}
                    </TD>
                    <TD align="right" label="Amount" className="tnum font-semibold">
                      <span className={voided ? "line-through" : ""}>
                        {money(expense.amount)}
                      </span>
                      {voided && (
                        <span className="mt-1 block">
                          <StatusBadge status="void" />
                        </span>
                      )}
                    </TD>
                    <TD label="Repeat">
                      <RecurrenceBadge
                        recurrence={expense.recurrence}
                        nextDueAt={expense.next_due_at}
                      />
                    </TD>
                    <TD align="right" label="Actions">
                      <div className="inline-flex items-center justify-end gap-1">
                        {receipt && (
                          <a
                            href={receipt}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="View receipt photo"
                            title="View receipt photo"
                            className="flex size-10 items-center justify-center rounded-xl text-muted transition-colors hover:bg-surface-2 hover:text-accent-ink"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={receipt}
                              alt="Receipt"
                              className="size-8 rounded-md border border-border object-cover"
                            />
                          </a>
                        )}
                        {!voided && canVoid && (
                          <VoidExpenseButton
                            expenseId={expense.id}
                            label={
                              expense.description || expense.category_name || "this expense"
                            }
                          />
                        )}
                        {voided && <Badge tone="neutral">Void</Badge>}
                      </div>
                    </TD>
                  </TRow>
                );
              })}
            </tbody>
          </Table>
        </Card>
      )}

      {rows.length > 300 && (
        <p className="mt-3 text-center text-xs text-faint">
          The totals cover all {rows.length.toLocaleString("en-NG")} expenses. The list shows the latest 300. Narrow the dates to see the rest.
        </p>
      )}
    </>
  );
}
