import { Plus, Receipt, Search } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { requireBusiness } from "@/lib/auth";
import { formatMoney, formatQty, formatRelative } from "@/lib/format";
import { resolveListRange } from "@/lib/period";
import { allRows } from "@/lib/supabase/all-rows";
import { createClient } from "@/lib/supabase/server";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ChipLink, ChipRow } from "@/components/ui/chips";
import { MiniStat } from "@/components/ui/stats";
import { EmptyState, ErrorState, PageHeader, PageSkeleton } from "@/components/ui/states";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";

export const metadata = { title: "Sales" };

const STATUS_FILTERS = [
  { key: "all", label: "All" },
  { key: "paid", label: "Paid" },
  { key: "partial", label: "Part paid" },
  { key: "unpaid", label: "Unpaid" },
  { key: "void", label: "Void" },
] as const;

type StatusKey = (typeof STATUS_FILTERS)[number]["key"];

const PERIODS = [
  { key: "all", label: "All time" },
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "month", label: "This month" },
] as const;

interface SaleListRow {
  id: string;
  invoice_no: string;
  sold: string;
  customer_name: string | null;
  sold_at: string;
  total: number;
  amount_paid: number;
  payment_status: string;
  status: string;
  method_name: string | null;
  is_credit: boolean;
}

function toParams(params: Record<string, string | undefined>): URLSearchParams {
  const sp = new URLSearchParams();
  for (const key of ["period", "from", "to", "status", "q"]) {
    const value = params[key];
    if (value) sp.set(key, value);
  }
  return sp;
}

function hrefWith(
  params: Record<string, string | undefined>,
  changes: Record<string, string | undefined>,
): string {
  const sp = toParams(params);
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined || value === "") sp.delete(key);
    else sp.set(key, value);
  }
  const qs = sp.toString();
  return qs ? `/sales?${qs}` : "/sales";
}

export default function SalesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SalesContent searchParams={searchParams} />
    </Suspense>
  );
}

async function SalesContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const { business } = await requireBusiness();
  const supabase = await createClient();

  const range = resolveListRange(params, "30d");
  const statusParam = STATUS_FILTERS.some((s) => s.key === params.status)
    ? (params.status as StatusKey)
    : "all";
  const q = (params.q ?? "").trim().slice(0, 80);

  let query = supabase
    .from("sales")
    .select(
      "id, invoice_no, customer_name, sold_at, total, amount_paid, payment_status, status, method_name, is_credit, sale_items(name, qty)",
    )
    .eq("business_id", business.id)
    .order("sold_at", { ascending: false })
    .order("id");

  if (range.from) query = query.gte("sold_at", range.from);
  if (range.to) query = query.lt("sold_at", range.to);

  if (statusParam === "void") {
    query = query.eq("status", "void");
  } else {
    query = query.eq("status", "completed");
    if (statusParam !== "all") query = query.eq("payment_status", statusParam);
  }

  const term = q.replace(/[%_,()\\]/g, " ").replace(/\s+/g, " ").trim();
  if (term) query = query.or(`invoice_no.ilike.%${term}%,customer_name.ilike.%${term}%`);

  const { data, error } = await allRows(query);
  if (error) {
    return (
      <ErrorState
        title="Could not load sales"
        description={error.message}
        action={
          <Button href="/sales" variant="secondary">
            Try again
          </Button>
        }
      />
    );
  }

  const rows: SaleListRow[] = (data ?? []).map((row) => ({
    id: String(row.id),
    invoice_no: String(row.invoice_no),
    sold: ((row.sale_items ?? []) as { name: string; qty: number }[]).map((i) => (Number(i.qty) === 1 ? i.name : `${i.name} × ${formatQty(Number(i.qty))}`)).join(", "),
    customer_name: row.customer_name === null ? null : String(row.customer_name),
    sold_at: String(row.sold_at),
    total: Number(row.total ?? 0),
    amount_paid: Number(row.amount_paid ?? 0),
    payment_status: String(row.payment_status ?? "unpaid"),
    status: String(row.status ?? "completed"),
    method_name: row.method_name === null ? null : String(row.method_name),
    is_credit: Boolean(row.is_credit),
  }));

  const completed = rows.filter((r) => r.status === "completed");
  const completedTotal = completed.reduce((sum, r) => sum + r.total, 0);
  const cashReceived = completed.reduce((sum, r) => sum + r.amount_paid, 0);
  const stillOwed = completed.reduce(
    (sum, r) => sum + Math.max(0, r.total - r.amount_paid),
    0,
  );
  const currency = business.currency;

  const hasFilters =
    statusParam !== "all" || q.length > 0 || range.key !== "all" || params.period !== undefined;

  return (
    <>
      <PageHeader
        title="Sales"
        description={`Every receipt for ${business.name} - who paid, who still owes and what was voided.`}
        actions={
          <Button href="/sales/new">
            <Plus className="size-4" />
            New sale
          </Button>
        }
      />

      <div className="mb-5 space-y-2.5">
        <ChipRow label="Date range">
          {PERIODS.map((option) => (
            <ChipLink
              key={option.key}
              href={hrefWith(params, {
                period: option.key === "all" ? "all" : option.key,
                from: undefined,
                to: undefined,
              })}
              active={range.key === option.key}
            >
              {option.label}
            </ChipLink>
          ))}
        </ChipRow>

        <div className="flex flex-wrap items-center gap-2">
          <ChipRow label="Payment status">
            {STATUS_FILTERS.map((option) => (
              <ChipLink
                key={option.key}
                href={hrefWith(params, {
                  status: option.key === "all" ? undefined : option.key,
                })}
                active={statusParam === option.key}
              >
                {option.label}
              </ChipLink>
            ))}
          </ChipRow>

          <form action="/sales" method="get" className="ml-auto flex min-w-0 basis-full items-center gap-2 sm:basis-auto">
            {params.period && <input type="hidden" name="period" value={params.period} />}
            {params.from && <input type="hidden" name="from" value={params.from} />}
            {params.to && <input type="hidden" name="to" value={params.to} />}
            {statusParam !== "all" && <input type="hidden" name="status" value={statusParam} />}
            <div className="relative min-w-0 flex-1 sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint"
                aria-hidden
              />
              <input
                type="search"
                name="q"
                defaultValue={q}
                placeholder="Receipt no. or customer"
                aria-label="Search sales"
                className="h-10 w-full rounded-xl border border-border-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
              />
            </div>
            <Button type="submit" variant="secondary" size="sm">
              Search
            </Button>
            {hasFilters && (
              <Link href="/sales" className="inline-flex min-h-11 items-center px-1 text-sm font-semibold text-accent-ink hover:underline">
                Clear
              </Link>
            )}
          </form>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat
          label={statusParam === "void" ? "Voided sales" : "Sales shown"}
          value={String(rows.length)}
          hint={range.label}
        />
        {statusParam === "void" ? (
          <MiniStat
            label="Voided value"
            value={formatMoney(rows.reduce((sum, r) => sum + r.total, 0), { currency })}
            hint="Not counted in your sales"
            tone="negative"
          />
        ) : (
          <>
            <MiniStat
              label="Sales total"
              value={formatMoney(completedTotal, { currency })}
              hint={`${completed.length} sale${completed.length === 1 ? "" : "s"}`}
            />
            <MiniStat
              label="Cash received"
              value={formatMoney(cashReceived, { currency })}
              hint="Money that actually landed"
              tone="positive"
            />
            <MiniStat
              label="Still owed"
              value={formatMoney(stillOwed, { currency })}
              hint={stillOwed > 0 ? "Balance on credit sales" : "Nothing outstanding"}
              tone={stillOwed > 0 ? "warning" : "positive"}
            />
          </>
        )}
      </div>

      {rows.length === 0 ? (
        hasFilters ? (
          <EmptyState
            icon={<Search className="size-5" />}
            title="No sales match those filters"
            description="Try another date range or payment status."
            action={
              <Button href="/sales" variant="secondary">
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<Receipt className="size-5" />}
            title="No sales yet"
            description="Record your first sale and your stock, cash and profit update by themselves."
            action={<Button href="/sales/new">Record a sale</Button>}
          />
        )
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <THead>
              <TH>Sold</TH>
              <TH>When</TH>
              <TH>Customer</TH>
              <TH>Method</TH>
              <TH align="right">Amount</TH>
              <TH>Status</TH>
            </THead>
            <tbody>
              {rows.slice(0, 300).map((sale) => (
                <TRow key={sale.id} href={`/sales/${sale.id}`}>
                  <TD label="Sold">
                    <Link
                      href={`/sales/${sale.id}`}
                      className="line-clamp-2 font-semibold text-ink hover:text-accent-ink"
                    >
                      {sale.sold || sale.invoice_no}
                    </Link>
                    {sale.sold && <span className="block text-xs text-muted">{sale.invoice_no}</span>}
                  </TD>
                  <TD label="When" className="whitespace-nowrap text-muted">
                    <span title={sale.sold_at}>{formatRelative(sale.sold_at)}</span>
                  </TD>
                  <TD label="Customer" className="text-muted">
                    {sale.customer_name ?? "Walk-in"}
                  </TD>
                  <TD label="Method" className="text-muted">
                    {sale.method_name ?? (sale.is_credit ? "Credit" : "—")}
                  </TD>
                  <TD align="right" label="Amount" className="tnum font-semibold">
                    {formatMoney(sale.total, { currency })}
                  </TD>
                  <TD label="Status">
                    <StatusBadge status={sale.status === "void" ? "void" : sale.payment_status} />
                  </TD>
                </TRow>
              ))}
            </tbody>
          </Table>
        </Card>
      )}

      {rows.length > 300 && (
        <p className="mt-3 text-center text-xs text-faint">
          The totals cover all {rows.length.toLocaleString("en-NG")} sales. The list shows the latest 300. Narrow the dates to see the rest.
        </p>
      )}
    </>
  );
}
