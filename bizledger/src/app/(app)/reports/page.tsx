import { ArrowLeft, BarChart3, Receipt, Wallet } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { requireBusiness } from "@/lib/auth";
import { formatMoney, formatPercent } from "@/lib/format";
import { can } from "@/lib/permissions";
import { resolveRange } from "@/lib/period";
import { createClient } from "@/lib/supabase/server";
import type { DashboardSummary } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardPad } from "@/components/ui/card";
import { MiniStat } from "@/components/ui/stats";
import { PageTabs } from "@/components/ui/page-tabs";
import { EmptyState, ErrorState, PageHeader, PageSkeleton } from "@/components/ui/states";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { DateRangeChips } from "@/components/dashboard/date-range";
import { DailyBars, ShareBars } from "@/components/reports/bars";
import {
  ReportExports,
  type BreakdownItem,
  type CashData,
  type PnlData,
  type SellerItem,
} from "@/components/reports/report-exports";

export const metadata = { title: "Reports" };

const TABS = [
  { key: "pnl", label: "Profit & loss" },
  { key: "cash", label: "Cash flow" },
  { key: "sellers", label: "Best sellers" },
  { key: "expenses", label: "Expense breakdown" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function emptyPnl(): PnlData {
  return {
    revenue: 0,
    tax_collected: 0,
    cogs: 0,
    gross_profit: 0,
    sales_count: 0,
    voided_count: 0,
    expenses: 0,
    net_profit: 0,
    expense_breakdown: [],
    by_day: [],
  };
}

function emptyCash(): CashData {
  return {
    cash_in: 0,
    cash_out: 0,
    net_cash: 0,
    from_sales: 0,
    from_debt_repayments: 0,
    on_expenses: 0,
    on_stock: 0,
    to_suppliers: 0,
    by_day: [],
  };
}

export default function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ReportsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ReportsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const { business, role } = await requireBusiness();

  if (!can(role, "reports.view")) {
    return (
      <EmptyState
        icon={<LockIcon />}
        title="Reports are not available to your role"
        description="Ask the business owner if you need access."
        action={<Button href="/dashboard" variant="secondary">Back to dashboard</Button>}
      />
    );
  }
  if (business.modules?.reports === false) {
    return (
      <EmptyState
        icon={<BarChart3 className="size-5" />}
        title="Reports is switched off"
        description="The business owner can turn Reports back on in Settings → Dashboard & modules."
        action={<Button href="/dashboard" variant="secondary">Back to dashboard</Button>}
      />
    );
  }

  const tab: TabKey = TABS.some((t) => t.key === params.tab)
    ? (params.tab as TabKey)
    : "pnl";
  const range = resolveRange(params, "month");
  const fromDate = new Date(range.from);
  const toDate = new Date(range.to);
  const spanMs = Math.max(toDate.getTime() - fromDate.getTime(), 86_400_000);
  const prevFrom = new Date(fromDate.getTime() - spanMs).toISOString();
  const prevTo = range.from;

  const currency = business.currency;
  const symbol = business.currency_symbol ?? null;
  const money = (value: number) => formatMoney(value, { currency, symbol });
  const canProfit = can(role, "reports.profit");

  const supabase = await createClient();

  // Sales staff may only see sales totals - every profit/cash/cost RPC is
  // manager-only in SQL, so we never call them for sales staff.
  if (!canProfit) {
    const { data, error } = await supabase.rpc("dashboard_summary", {
      p_business_id: business.id,
      p_from: range.from,
      p_to: range.to,
    });
    if (error) {
      return <ErrorState title="Could not load your numbers" description={error.message} />;
    }
    const summary = data as DashboardSummary;
    return (
      <>
        <PageHeader
          title="Reports"
          description={`Your sales for ${range.label.toLowerCase()}. Cost and profit reports are for managers and the owner.`}
        />
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MiniStat label="Sales" value={money(summary.sales_total)} hint={range.label} icon={<Receipt className="size-4" />} />
          <MiniStat label="Number of sales" value={String(summary.sales_count)} hint={`Average ${money(summary.avg_sale)}`} />
          <MiniStat label="Cash received" value={money(summary.cash_received)} hint="Money that actually landed" tone="positive" />
          <MiniStat label="Still owed" value={money(summary.credit_sales_outstanding)} hint="On credit sales" tone="warning" />
        </div>
        <div className="card card-pad max-w-2xl">
          <h2 className="text-base font-semibold">Profit reports are for managers</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            Cost prices, profit, cash flow and expenses are hidden from Sales Staff. Ask the
            business owner for the Manager role if you need those numbers.
          </p>
          <div className="mt-4">
            <Button href="/sales" variant="secondary">
              Back to sales
            </Button>
          </div>
        </div>
      </>
    );
  }

  const [pnlRes, prevPnlRes, cashRes, prevCashRes, sellersRes, breakdownRes] =
    await Promise.all([
      supabase.rpc("profit_and_loss", {
        p_business_id: business.id,
        p_from: range.from,
        p_to: range.to,
      }),
      supabase.rpc("profit_and_loss", {
        p_business_id: business.id,
        p_from: prevFrom,
        p_to: prevTo,
      }),
      supabase.rpc("cash_flow", {
        p_business_id: business.id,
        p_from: range.from,
        p_to: range.to,
      }),
      supabase.rpc("cash_flow", {
        p_business_id: business.id,
        p_from: prevFrom,
        p_to: prevTo,
      }),
      supabase.rpc("best_sellers", {
        p_business_id: business.id,
        p_from: range.from,
        p_to: range.to,
        p_limit: 10,
      }),
      supabase.rpc("expense_breakdown", {
        p_business_id: business.id,
        p_from: range.from,
        p_to: range.to,
      }),
    ]);

  const currentError =
    tab === "pnl"
      ? pnlRes.error
      : tab === "cash"
        ? cashRes.error
        : tab === "sellers"
          ? sellersRes.error
          : breakdownRes.error;

  if (currentError) {
    return (
      <ErrorState
        title="Could not load this report"
        description={currentError.message}
        action={
          <Button href="/reports" variant="secondary">
            Try again
          </Button>
        }
      />
    );
  }

  const pnl = (pnlRes.data as PnlData | null) ?? emptyPnl();
  const prevPnl = (prevPnlRes.data as PnlData | null) ?? emptyPnl();
  const cash = (cashRes.data as CashData | null) ?? emptyCash();
  const prevCash = (prevCashRes.data as CashData | null) ?? emptyCash();
  const sellers = (sellersRes.data as SellerItem[] | null) ?? [];
  const breakdown = (breakdownRes.data as BreakdownItem[] | null) ?? [];
  const expenseBreakdown = pnl.expense_breakdown.length > 0 ? pnl.expense_breakdown : breakdown;

  const grossMargin = pnl.revenue > 0 ? (pnl.gross_profit / pnl.revenue) * 100 : 0;
  const netMargin = pnl.revenue > 0 ? (pnl.net_profit / pnl.revenue) * 100 : 0;
  const breakdownTotal = breakdown.reduce((sum, item) => sum + item.amount, 0);

  return (
    <>
      <PageHeader
        title="Reports"
        description={`${range.label} · compared with the period before`}
        actions={
          can(role, "reports.export") ? (
            <ReportExports
              businessName={business.name}
              rangeLabel={range.label}
              from={range.from}
              to={range.to}
              currency={currency}
              tab={tab}
              pnl={pnl}
              cash={cash}
              sellers={sellers}
              breakdown={breakdown}
            />
          ) : undefined
        }
      />

      <PageTabs
        current={tab}
        tabs={TABS.map((t) => ({
          key: t.key,
          label: t.label,
          href: `/reports?tab=${t.key}${
            params.period ? `&period=${encodeURIComponent(params.period)}` : ""
          }${params.from ? `&from=${encodeURIComponent(params.from)}` : ""}${
            params.to ? `&to=${encodeURIComponent(params.to)}` : ""
          }`,
        }))}
      />

      <div className="mb-5">
        <DateRangeChips value={range.key} />
      </div>

      {tab === "pnl" && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MiniStat
              label="Revenue"
              value={money(pnl.revenue)}
              hint={`Before tax · previous ${money(prevPnl.revenue)}`}
              icon={<Receipt className="size-4" />}
            />
            <MiniStat
              label="Cost of goods sold"
              value={money(pnl.cogs)}
              hint="What the sold items cost you"
              tone="negative"
            />
            <MiniStat
              label="Gross profit"
              value={money(pnl.gross_profit)}
              hint={`${formatPercent(grossMargin, false)} margin · previous ${money(prevPnl.gross_profit)}`}
              tone={pnl.gross_profit >= 0 ? "positive" : "negative"}
            />
            <MiniStat
              label="Operating expenses"
              value={money(pnl.expenses)}
              hint={`Previous ${money(prevPnl.expenses)}`}
              tone="negative"
            />
            <MiniStat
              label="Net profit"
              value={money(pnl.net_profit)}
              hint={`${formatPercent(netMargin, false)} margin · previous ${money(prevPnl.net_profit)}`}
              tone={pnl.net_profit >= 0 ? "positive" : "negative"}
              icon={<BarChart3 className="size-4" />}
            />
            <MiniStat
              label="Tax collected"
              value={money(pnl.tax_collected)}
              hint="Added to customer receipts"
            />
            <MiniStat
              label="Sales counted"
              value={String(pnl.sales_count)}
              hint={`${pnl.voided_count} voided in this period`}
            />
            <MiniStat
              label="Expenses counted"
              value={String(expenseBreakdown.reduce((sum, item) => sum + item.count, 0))}
              hint="Voided expenses are excluded"
            />
          </div>

          {pnl.by_day.length === 0 ? (
            <EmptyState
              icon={<BarChart3 className="size-5" />}
              title="Nothing in this period"
              description="Record a sale or an expense and your daily numbers will show up here."
              action={<Button href="/sales/new">Record a sale</Button>}
            />
          ) : (
            <>
              <Card>
                <CardPad>
                  <CardHeader
                    title="Day by day"
                    description="Revenue and operating expenses each day"
                  />
                  <div className="mt-3 flex items-center gap-4 text-xs font-medium text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="size-2.5 rounded-full bg-accent" /> Revenue
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="size-2.5 rounded-full bg-warning" /> Expenses
                    </span>
                  </div>
                  <div className="mt-4">
                    <DailyBars days={pnl.by_day} mode="pnl" money={money} />
                  </div>
                </CardPad>
              </Card>

              <Card>
                <CardPad>
                  <CardHeader
                    title="Expenses by category"
                    description="Where your running costs went"
                    action={
                      <Link href="/expenses" className="text-sm font-semibold text-accent-ink hover:underline">
                        All expenses
                      </Link>
                    }
                  />
                  <div className="mt-4">
                    <ShareBars
                      items={expenseBreakdown.map((item) => ({
                        label: item.category,
                        value: item.amount,
                        count: item.count,
                      }))}
                      money={money}
                      emptyText="No operating expenses in this period."
                    />
                  </div>
                </CardPad>
              </Card>
            </>
          )}
        </div>
      )}

      {tab === "cash" && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MiniStat
              label="Cash in"
              value={money(cash.cash_in)}
              hint={`Previous ${money(prevCash.cash_in)}`}
              tone="positive"
              icon={<ArrowLeft className="size-4" />}
            />
            <MiniStat
              label="Cash out"
              value={money(cash.cash_out)}
              hint={`Previous ${money(prevCash.cash_out)}`}
              tone="negative"
            />
            <MiniStat
              label="Net cash"
              value={money(cash.net_cash)}
              hint={`Previous ${money(prevCash.net_cash)}`}
              tone={cash.net_cash >= 0 ? "positive" : "negative"}
              icon={<Wallet className="size-4" />}
            />
            <MiniStat label="From sales" value={money(cash.from_sales)} hint="Money collected on sales" />
            <MiniStat
              label="Debt repayments"
              value={money(cash.from_debt_repayments)}
              hint="Customers paying what they owed"
            />
            <MiniStat
              label="Running costs"
              value={money(cash.on_expenses)}
              hint="Rent, fuel, salaries and other expenses"
              tone="negative"
            />
            <MiniStat
              label="Spent on stock"
              value={money(cash.on_stock)}
              hint="Cash out, not an expense"
              tone="negative"
            />
            <MiniStat
              label="Paid to suppliers"
              value={money(cash.to_suppliers)}
              hint="Paying off supplier debts"
              tone="negative"
            />
          </div>

          <div className="rounded-2xl border border-accent/20 bg-accent-soft px-4 py-3 text-sm leading-relaxed text-accent-ink">
            Buying stock is cash leaving the business, not an expense. Its cost only reduces
            profit when you actually sell the item.
          </div>

          {cash.by_day.length === 0 ? (
            <EmptyState
              icon={<Wallet className="size-5" />}
              title="No cash moved in this period"
              description="Record a sale or a payment and your daily cash in and out will appear here."
              action={<Button href="/sales/new">Record a sale</Button>}
            />
          ) : (
            <Card>
              <CardPad>
                <CardHeader
                  title="Money in and out, day by day"
                  description="Only money that actually changed hands"
                />
                <div className="mt-3 flex items-center gap-4 text-xs font-medium text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-accent" /> Cash in
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-negative" /> Cash out
                  </span>
                </div>
                <div className="mt-4">
                  <DailyBars days={cash.by_day} mode="cash" money={money} />
                </div>
              </CardPad>
            </Card>
          )}
        </div>
      )}

      {tab === "sellers" && (
        <div className="space-y-5">
          {sellers.length === 0 ? (
            <EmptyState
              icon={<BarChart3 className="size-5" />}
              title="No sales in this period"
              description="Once you record sales, your top products show up here by revenue and profit."
              action={<Button href="/sales/new">Record a sale</Button>}
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <MiniStat label="Products sold" value={String(sellers.length)} hint="Top 10 by revenue" />
                <MiniStat
                  label="Revenue from top sellers"
                  value={money(sellers.reduce((sum, s) => sum + s.revenue, 0))}
                  tone="positive"
                />
                <MiniStat
                  label="Profit from top sellers"
                  value={money(sellers.reduce((sum, s) => sum + s.profit, 0))}
                  tone="accent"
                />
                <MiniStat
                  label="Units sold"
                  value={String(sellers.reduce((sum, s) => sum + s.qty, 0))}
                  hint="Across these products"
                />
              </div>

              <Card>
                <CardPad>
                  <CardHeader
                    title="Best sellers"
                    description="Ranked by revenue, before tax"
                  />
                  <div className="mt-4">
                    <ShareBars
                      items={sellers.map((s) => ({ label: s.name, value: s.revenue }))}
                      money={money}
                    />
                  </div>
                </CardPad>
              </Card>

              <Card className="overflow-hidden">
                <Table>
                  <THead>
                    <TH>Product</TH>
                    <TH align="right">Qty sold</TH>
                    <TH align="right">Revenue</TH>
                    <TH align="right">Profit</TH>
                    <TH align="right">Sales</TH>
                  </THead>
                  <tbody>
                    {sellers.map((seller) => (
                      <TRow key={seller.product_id}>
                        <TD label="Product" className="font-medium">{seller.name}</TD>
                        <TD align="right" label="Qty sold" className="tnum">{seller.qty}</TD>
                        <TD align="right" label="Revenue" className="tnum font-semibold">
                          {money(seller.revenue)}
                        </TD>
                        <TD
                          align="right"
                          label="Profit"
                          className={`tnum font-semibold ${seller.profit >= 0 ? "text-positive" : "text-negative"}`}
                        >
                          {money(seller.profit)}
                        </TD>
                        <TD align="right" label="Sales" className="tnum text-muted">
                          {seller.orders}
                        </TD>
                      </TRow>
                    ))}
                  </tbody>
                </Table>
              </Card>
            </>
          )}
        </div>
      )}

      {tab === "expenses" && (
        <div className="space-y-5">
          {breakdown.length === 0 ? (
            <EmptyState
              icon={<Wallet className="size-5" />}
              title="No expenses in this period"
              description="Record rent, transport, utilities or wages and they will be grouped by category here."
              action={<Button href="/expenses">Go to expenses</Button>}
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <MiniStat
                  label="Total expenses"
                  value={money(breakdownTotal)}
                  hint={range.label}
                  tone="negative"
                />
                <MiniStat
                  label="Categories"
                  value={String(breakdown.length)}
                  hint="With spending in this period"
                />
                <MiniStat
                  label="Largest category"
                  value={breakdown[0]?.category ?? "—"}
                  hint={breakdown[0] ? money(breakdown[0].amount) : undefined}
                />
                <MiniStat
                  label="Entries"
                  value={String(breakdown.reduce((sum, item) => sum + item.count, 0))}
                  hint="Voided expenses excluded"
                />
              </div>

              <Card>
                <CardPad>
                  <CardHeader
                    title="Where your money went"
                    description="Share of each category"
                    action={
                      <Link href="/expenses" className="text-sm font-semibold text-accent-ink hover:underline">
                        All expenses
                      </Link>
                    }
                  />
                  <div className="mt-4">
                    <ShareBars
                      items={breakdown.map((item) => ({
                        label: item.category,
                        value: item.amount,
                        count: item.count,
                      }))}
                      money={money}
                    />
                  </div>
                </CardPad>
              </Card>

              <Card className="overflow-hidden">
                <Table>
                  <THead>
                    <TH>Category</TH>
                    <TH align="right">Amount</TH>
                    <TH align="right">Share</TH>
                    <TH align="right">Count</TH>
                  </THead>
                  <tbody>
                    {breakdown.map((item) => (
                      <TRow key={item.category}>
                        <TD label="Category" className="font-medium">{item.category}</TD>
                        <TD align="right" label="Amount" className="tnum font-semibold">
                          {money(item.amount)}
                        </TD>
                        <TD align="right" label="Share" className="tnum text-muted">
                          {breakdownTotal > 0
                            ? formatPercent((item.amount / breakdownTotal) * 100, false)
                            : "0.0%"}
                        </TD>
                        <TD align="right" label="Count" className="tnum text-muted">
                          {item.count}
                        </TD>
                      </TRow>
                    ))}
                  </tbody>
                </Table>
              </Card>
            </>
          )}
        </div>
      )}
    </>
  );
}

function LockIcon() {
  return <BarChart3 className="size-5" />;
}
