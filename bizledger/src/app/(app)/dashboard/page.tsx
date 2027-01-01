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
import { dateOnly, daysFromNow, resolveRange } from "@/lib/period";
import { formatMoney, formatRelative, formatShortDate } from "@/lib/format";
import { can } from "@/lib/permissions";
import { DEFAULT_DASHBOARD_CARDS, type DashboardSummary } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardHeader, CardPad } from "@/components/ui/card";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/states";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { DateRangeChips } from "@/components/dashboard/date-range";
import { StatCard } from "@/components/dashboard/stat-card";
import { TrendChart, type TrendDay } from "@/components/dashboard/trend-chart";
import { Brief } from "@/components/bot/brief";
import { buildBrief } from "@/lib/bot/brief";
import { serverBackend } from "@/lib/bot/server";
import { doneReminderAction } from "@/actions/bot";

export const metadata = { title: "Dashboard" };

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
  const range = resolveRange(params, "today");

  const context = await requireBusiness();
  const { business, role, user } = context;
  const supabase = await createClient();
  const showProfit = can(role, "dashboard.profitCards");
  const showExpenses = can(role, "expenses.view");

  const fortnight = resolveRange({ period: "custom", from: dateOnly(daysFromNow(-13)), to: dateOnly() });
  const [summaryResult, recentSales, lowStock, counts, brief, reminders, trend] = await Promise.all([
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
      supabase.from("products").select("id", { count: "exact", head: true }).eq("business_id", business.id),
      supabase.from("sales").select("id", { count: "exact", head: true }).eq("business_id", business.id),
      supabase.from("expenses").select("id", { count: "exact", head: true }).eq("business_id", business.id),
      supabase.from("business_members").select("user_id", { count: "exact", head: true }).eq("business_id", business.id),
    ]),
    // The notes are a help, never a reason for the page to fail.
    buildBrief(serverBackend(context, supabase)).catch((e) => (console.error("brief", e), [])),
    supabase.from("reminders").select("id, title, due_at").eq("business_id", business.id).eq("user_id", user.id).is("done_at", null).lte("due_at", daysFromNow(1).toISOString()).order("due_at").limit(5),
    showExpenses ? supabase.rpc("profit_and_loss", { p_business_id: business.id, p_from: fortnight.from, p_to: fortnight.to }) : null,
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
  const byDay = new Map(((trend?.data?.by_day ?? []) as Array<{ date: string; revenue: number; expenses: number }>).map((d) => [d.date, d]));
  const days: TrendDay[] = Array.from({ length: 14 }, (_, i) => {
    const date = dateOnly(new Date(new Date(fortnight.from).getTime() + i * 86_400_000));
    return { date, sales: Number(byDay.get(date)?.revenue ?? 0), costs: Number(byDay.get(date)?.expenses ?? 0) };
  });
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
      lowerIsBetter: true,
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
            ? `${formatShortDate(range.from)} – ${formatShortDate(new Date(new Date(range.to).getTime() - 1))}`
            : `Last ${range.key.replace("d", " days")}`;

  return (
    <>
      <PageHeader
        title={business.name}
        description={`${periodLabel} · compared with the period before`}
        actions={<DateRangeChips value={range.key} />}
      />

      <div data-tour="numbers" className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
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
        <section className="min-w-0 space-y-5 lg:col-span-2">
          <Brief items={brief}>
            {reminders.data?.length
              ? reminders.data.map((r) => (
                  <li key={r.id} className="flex items-center gap-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{r.title}</p>
                      <p className="text-sm text-white/80">Reminder, {formatShortDate(r.due_at)}</p>
                    </div>
                    <form action={doneReminderAction.bind(null, r.id)}>
                      <button type="submit" className="h-11 rounded-xl border border-white/40 px-4 text-sm font-semibold hover:bg-white/10">Done</button>
                    </form>
                  </li>
                ))
              : null}
          </Brief>
          {trend && !trend.error && (
            <Card>
              <CardPad>
                <CardHeader title="Sales and running costs" description="The last 14 days" className="mb-2" />
                <TrendChart days={days} currency={currency} />
              </CardPad>
            </Card>
          )}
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
                    Everything is above its low-stock level.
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
        <p className="mt-3 text-xs text-faint">Your progress is saved as you go.</p>
      </CardPad>
    </Card>
  );
}
