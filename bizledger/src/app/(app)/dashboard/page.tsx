import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  HandCoins,
  Package,
  Percent,
  Receipt,
  Wallet,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { requireBusiness } from "@/lib/auth";
import { formatMoney, formatRelative, formatShortDate } from "@/lib/format";
import { can } from "@/lib/permissions";
import { DEFAULT_DASHBOARD_CARDS, type DashboardSummary } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardHeader, CardPad } from "@/components/ui/card";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/states";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { DateRangeChips, type PeriodKey } from "@/components/dashboard/date-range";
import { StatCard } from "@/components/dashboard/stat-card";

export const metadata = { title: "Dashboard" };

type Range = { from: string; to: string; key: PeriodKey };

function resolveRange(params: Record<string, string | undefined>): Range {
  const key = (params.period as PeriodKey) ?? "today";
  const now = new Date();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

  const day = (offset: number) => {
    const d = startOfDay(now);
    d.setDate(d.getDate() + offset);
    return d;
  };
  const iso = (d: Date) => d.toISOString();

  switch (key) {
    case "yesterday": {
      const d = day(-1);
      const end = new Date(d);
      end.setDate(end.getDate() + 1);
      return { from: iso(d), to: iso(end), key };
    }
    case "7d":
      return { from: iso(day(-6)), to: iso(new Date(now.getTime() + 86_400_000)), key };
    case "30d":
      return { from: iso(day(-29)), to: iso(new Date(now.getTime() + 86_400_000)), key };
    case "month": {
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: iso(first), to: iso(new Date(now.getTime() + 86_400_000)), key };
    }
    case "custom": {
      const from = params.from ? new Date(params.from) : day(-29);
      const to = params.to ? new Date(params.to) : now;
      const end = new Date(to);
      end.setDate(end.getDate() + 1);
      return { from: iso(from), to: iso(end), key: "custom" };
    }
    default:
      return { from: iso(startOfDay(now)), to: iso(new Date(now.getTime() + 86_400_000)), key: "today" };
  }
}

export default function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DashboardContent searchParams={searchParams} />
    </Suspense>
  );
}

async function DashboardContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const range = resolveRange(params);

  const { business, role } = await requireBusiness();
  const supabase = await createClient();
  const showProfit = can(role, "dashboard.profitCards");
  const showExpenses = can(role, "expenses.view");

  const [summaryResult, recentSales, lowStock, counts] = await Promise.all([
    supabase.rpc("dashboard_summary", {
      p_business_id: business.id,
      p_from: range.from,
      p_to: range.to,
    }),
    supabase
      .from("sales")
      .select("id, invoice_no, total, payment_status, sold_at, customer_name, method_name, status")
      .eq("business_id", business.id)
      .order("sold_at", { ascending: false })
      .limit(6),
    supabase.rpc("low_stock", { p_business_id: business.id }),
    Promise.all([
      supabase.from("products").select("id", { count: "exact", head: true }),
      supabase.from("sales").select("id", { count: "exact", head: true }),
      supabase.from("expenses").select("id", { count: "exact", head: true }),
      supabase.from("business_members").select("user_id", { count: "exact", head: true }),
    ]),
  ]);

  if (summaryResult.error) {
    return (
      <div className="rounded-2xl border border-negative/25 bg-negative-soft p-5">
        <h1 className="font-semibold text-negative">Could not load your numbers</h1>
        <p className="mt-1 text-sm text-negative/80">{summaryResult.error.message}</p>
      </div>
    );
  }

  const summary = summaryResult.data as DashboardSummary;
  const currency = business.currency;
  const prev = summary.previous;

  const delta = (current: number | null | undefined, previous: number | null | undefined) => {
    if (current == null || previous == null) return null;
    if (previous === 0) return current === 0 ? 0 : null;
    return ((current - previous) / Math.abs(previous)) * 100;
  };

  const cardDefs: Record<string, React.ComponentProps<typeof StatCard>> = {
    sales: {
      label: "Sales",
      value: summary.sales_total,
      delta: delta(summary.sales_total, prev.sales_total),
      icon: <Receipt className="size-4" />,
      href: "/sales",
      highlight: true,
      footnote: `${summary.sales_count} sale${summary.sales_count === 1 ? "" : "s"} · avg ${formatMoney(summary.avg_sale, { currency })}`,
    },
    grossProfit: {
      label: "Gross profit",
      value: summary.gross_profit ?? 0,
      delta: delta(summary.gross_profit, prev.gross_profit),
      icon: <TrendingUp className="size-4" />,
      href: "/reports",
      tone: "positive",
      footnote: "Sales minus what the goods cost you",
    },
    netProfit: {
      label: "Net profit",
      value: summary.net_profit ?? 0,
      delta: delta(summary.net_profit, prev.net_profit),
      icon: <Percent className="size-4" />,
      href: "/reports",
      tone: (summary.net_profit ?? 0) < 0 ? "negative" : "positive",
      footnote: "After running costs",
    },
    cashReceived: {
      label: "Cash received",
      value: summary.cash_received,
      delta: delta(summary.cash_received, prev.cash_received),
      icon: <Banknote className="size-4" />,
      href: "/reports?tab=cash",
      footnote: "Money that actually landed",
    },
    expenses: {
      label: "Expenses",
      value: summary.expenses_total ?? 0,
      delta: delta(summary.expenses_total, prev.expenses_total),
      icon: <Wallet className="size-4" />,
      href: "/expenses",
      tone: "negative",
      footnote: "Running costs this period",
    },
    owedToMe: {
      label: "Money owed to me",
      value: summary.owed_to_me,
      icon: <ArrowDownLeft className="size-4" />,
      href: "/debts?tab=receivable",
      tone: "positive",
      footnote:
        summary.owed_to_me_overdue > 0
          ? `${formatMoney(summary.owed_to_me_overdue, { currency })} overdue`
          : "Nothing overdue",
    },
    iOwe: {
      label: "Money I owe",
      value: summary.i_owe,
      icon: <ArrowUpRight className="size-4" />,
      href: "/debts?tab=payable",
      tone: "negative",
      footnote:
        summary.i_owe_overdue > 0
          ? `${formatMoney(summary.i_owe_overdue, { currency })} overdue`
          : "Nothing overdue",
    },
    lowStock: {
      label: "Low stock",
      value: summary.low_stock_count,
      format: "count",
      icon: <Package className="size-4" />,
      href: "/inventory?filter=low",
      tone: summary.low_stock_count > 0 ? "negative" : "positive",
      footnote: summary.low_stock_count > 0 ? "At or below your threshold" : "All good",
    },
  };

  const order =
    Array.isArray(business.dashboard_cards) && business.dashboard_cards.length > 0
      ? business.dashboard_cards
      : DEFAULT_DASHBOARD_CARDS;

  const visibleCards = order
    .map((key) => cardDefs[key])
    .filter((card): card is React.ComponentProps<typeof StatCard> => Boolean(card))
    .filter((card) => {
      if (card.label === "Gross profit" || card.label === "Net profit") return showProfit;
      if (card.label === "Expenses") return showExpenses;
      return true;
    });

  const periodLabel =
    range.key === "today"
      ? "Today"
      : range.key === "yesterday"
        ? "Yesterday"
        : range.key === "month"
          ? "This month"
          : range.key === "custom"
            ? `${formatShortDate(range.from)} – ${formatShortDate(range.to)}`
            : `Last ${range.key.replace("d", " days")}`;

  return (
    <>
      <PageHeader
        title={business.name}
        description={`${periodLabel} · compared with the period before`}
        actions={<DateRangeChips value={range.key} />}
      />

      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {visibleCards.map((card) => (
          <StatCard key={card.label} {...card} currency={currency} />
        ))}
      </div>

      {visibleCards.length === 0 && (
        <EmptyState
          title="No cards selected"
          description="Choose which numbers you want to see first."
          action={
            <Link href="/settings?tab=dashboard" className="text-sm font-semibold text-accent-ink">
              Customise dashboard
            </Link>
          }
        />
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <Card>
            <CardPad>
              <CardHeader
                title="Recent sales"
                description="Newest first"
                action={
                  <Link href="/sales" className="text-sm font-semibold text-accent-ink hover:underline">
                    View all
                  </Link>
                }
              />
            </CardPad>
            {(recentSales.data ?? []).length === 0 ? (
              <div className="px-5 pb-5">
                <EmptyState
                  icon={<Receipt className="size-5" />}
                  title="No sales yet"
                  description="Record your first sale and your numbers come alive."
                  action={
                    <Link
                      href="/sales/new"
                      className="inline-flex h-11 items-center rounded-xl bg-accent px-5 text-sm font-semibold text-white hover:bg-accent-hover"
                    >
                      Record a sale
                    </Link>
                  }
                />
              </div>
            ) : (
              <div className="px-2 pb-2">
                <Table>
                  <THead>
                    <TH>Receipt</TH>
                    <TH>When</TH>
                    <TH>Customer</TH>
                    <TH align="right">Amount</TH>
                    <TH>Status</TH>
                  </THead>
                  <tbody>
                    {(recentSales.data ?? []).map((sale) => (
                      <TRow key={sale.id} href={`/sales/${sale.id}`}>
                        <TD label="Receipt">
                          <Link
                            href={`/sales/${sale.id}`}
                            className="font-semibold text-ink hover:text-accent-ink"
                          >
                            {sale.invoice_no}
                          </Link>
                        </TD>
                        <TD label="When" className="text-muted">
                          {formatRelative(sale.sold_at)}
                        </TD>
                        <TD label="Customer" className="text-muted">
                          {sale.customer_name ?? "Walk-in"}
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
              </div>
            )}
          </Card>
        </section>

        <aside className="space-y-5">
          <Checklist
            counts={{
              products: counts[0].count ?? 0,
              sales: counts[1].count ?? 0,
              expenses: counts[2].count ?? 0,
              members: counts[3].count ?? 0,
            }}
            branded={Boolean(business.logo_url || business.receipt_footer)}
            canManageTeam={can(role, "team.manage")}
          />

          <Card>
            <CardPad>
              <CardHeader
                title="Low stock"
                description="At or below your threshold"
                action={
                  <Link href="/inventory" className="text-sm font-semibold text-accent-ink hover:underline">
                    Inventory
                  </Link>
                }
              />
              <ul className="mt-3 space-y-2.5">
                {((lowStock.data as Array<Record<string, unknown>>) ?? []).length === 0 ? (
                  <li className="rounded-xl bg-positive-soft px-3.5 py-3 text-sm font-medium text-positive">
                    Everything is above its threshold. Nice.
                  </li>
                ) : (
                  ((lowStock.data as Array<Record<string, unknown>>) ?? []).slice(0, 5).map((item) => (
                    <li
                      key={String(item.id)}
                      className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3.5 py-2.5"
                    >
                      <span className="min-w-0 truncate text-sm font-medium">{String(item.name)}</span>
                      <Badge tone="warning">
                        {formatMoney(Number(item.stock_qty), { bare: true, compactDecimals: true })} left
                      </Badge>
                    </li>
                  ))
                )}
              </ul>
            </CardPad>
          </Card>
        </aside>
      </div>
    </>
  );
}

function Checklist({
  counts,
  branded,
  canManageTeam,
}: {
  counts: { products: number; sales: number; expenses: number; members: number };
  branded: boolean;
  canManageTeam: boolean;
}) {
  const steps = [
    { done: counts.products > 0, label: "Add your products", href: "/inventory" },
    { done: counts.sales > 0, label: "Record your first sale", href: "/sales/new" },
    { done: counts.expenses > 0, label: "Log an expense", href: "/expenses" },
    { done: branded, label: "Add your logo and receipt footer", href: "/settings?tab=branding" },
    ...(canManageTeam
      ? [{ done: counts.members > 1, label: "Invite a team member", href: "/settings?tab=team" }]
      : []),
  ];

  const done = steps.filter((s) => s.done).length;
  const complete = done === steps.length;

  return (
    <Card>
      <CardPad>
        <CardHeader
          title={complete ? "You are all set" : "Finish setting up"}
          description={complete ? "Everything is in place." : `${done} of ${steps.length} done`}
        />
        <ul className="mt-3 space-y-2">
          {steps.map((step) => (
            <li key={step.label}>
              <Link
                href={step.href}
                className="flex items-center gap-3 rounded-xl px-2 py-2 text-sm transition-colors hover:bg-surface-2"
              >
                <span
                  className={`flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold ${
                    step.done
                      ? "border-positive bg-positive text-white"
                      : "border-border-strong text-transparent"
                  }`}
                  aria-hidden
                >
                  ✓
                </span>
                <span className={step.done ? "text-muted line-through" : "font-medium"}>
                  {step.label}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-faint">Setup saves as you go - nothing is lost.</p>
      </CardPad>
    </Card>
  );
}
