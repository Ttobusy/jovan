import {
  Activity,
  Ban,
  BadgeCheck,
  Building2,
  CreditCard,
  PauseCircle,
  PlayCircle,
  Search,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import {
  getAdminStats,
  listBillingEvents,
  findTransfer,
  listBusinesses,
  listTransfers,
  type BusinessRow,
} from "@/actions/admin";
import { formatShortDate } from "@/lib/format";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardHeader, CardPad } from "@/components/ui/card";
import { PageSkeleton } from "@/components/ui/states";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { AdminActions } from "@/components/admin/admin-actions";
import { PlanTransfers } from "@/components/admin/plan-transfers";
import { readPlanBank } from "@/lib/billing";

export const metadata = { title: "Platform admin" };

export default function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; pay?: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminContent searchParams={searchParams} />
    </Suspense>
  );
}

async function AdminContent({ searchParams }: { searchParams: Promise<{ q?: string; pay?: string }> }) {
  const params = await searchParams;
  const query = (params.q ?? "").trim().toLowerCase();

  const [stats, businesses, events, transfers, bank, found] = await Promise.all([
    getAdminStats(),
    listBusinesses(),
    listBillingEvents(15),
    listTransfers(),
    readPlanBank(),
    params.pay ? findTransfer(params.pay.slice(0, 300)) : null,
  ]);

  const filtered = query
    ? businesses.filter(
        (b) =>
          b.name.toLowerCase().includes(query) ||
          (b.owner_email ?? "").toLowerCase().includes(query) ||
          b.id.includes(query),
      )
    : businesses;

  const paid = stats.monthlyRevenue + stats.yearlyRevenueMonthlyEquiv;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Platform admin</h1>
        <p className="mt-1.5 text-sm text-muted">
          {stats.totalBusinesses} business{stats.totalBusinesses === 1 ? "" : "es"} on the
          platform · {stats.salesLast30d} sales in the last 30 days
        </p>
      </div>

      <PlanTransfers rows={transfers} bank={bank} typed={params.pay ?? ""} found={found} />

      {/* Headline numbers */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat
          icon={<Building2 className="size-4" />}
          label="Businesses"
          value={String(stats.totalBusinesses)}
          footnote={`${stats.trialing} on trial`}
        />
        <Stat
          icon={<BadgeCheck className="size-4" />}
          label="Active subs"
          value={String(stats.activeSubscriptions)}
          footnote={`${stats.suspended} suspended`}
          tone={stats.suspended > 0 ? "negative" : "positive"}
        />
        <Stat
          icon={<CreditCard className="size-4" />}
          label="Monthly revenue"
          value={`₦${paid.toLocaleString("en-NG")}`}
          footnote={`₦${stats.monthlyRevenue.toLocaleString("en-NG")} monthly + yearly spread`}
          highlight
        />
        <Stat
          icon={<Activity className="size-4" />}
          label="Sales (30d)"
          value={String(stats.salesLast30d)}
          footnote="Across all businesses"
        />
        <Stat
          icon={<PauseCircle className="size-4" />}
          label="Suspended"
          value={String(stats.suspended)}
          footnote={stats.suspended === 0 ? "All clear" : "Writes are blocked"}
          tone={stats.suspended > 0 ? "negative" : "positive"}
        />
      </div>

      {/* Search + list */}
      <Card>
        <CardPad>
          <CardHeader
            title="Businesses"
            description="Search by business name, owner email or ID."
          />
          <form className="mt-3" action="/admin" method="get">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint"
                aria-hidden
              />
              <input
                type="search"
                name="q"
                defaultValue={params.q ?? ""}
                placeholder="Search businesses…"
                className="h-11 w-full rounded-xl border border-border-strong bg-surface pl-9 pr-3.5 text-base focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
              />
            </div>
          </form>
        </CardPad>

        <div className="px-2 pb-2">
          {filtered.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-muted">
              No business matches “{params.q}”.
            </p>
          ) : (
            <Table>
              <THead>
                <TH>Business</TH>
                <TH>Owner</TH>
                <TH>Plan</TH>
                <TH>Status</TH>
                <TH align="right">Sales 30d</TH>
                <TH align="right">Period ends</TH>
                <TH align="right">Actions</TH>
              </THead>
              <tbody>
                {filtered.map((business) => (
                  <TRow key={business.id}>
                    <TD label="Business">
                      <Link
                        href={`/admin/${business.id}`}
                        className="font-semibold text-ink hover:text-accent-ink"
                      >
                        {business.name}
                      </Link>
                      <span className="block text-xs text-faint">
                        {business.member_count} member
                        {business.member_count === 1 ? "" : "s"} · joined{" "}
                        {formatShortDate(business.created_at)}
                      </span>
                    </TD>
                    <TD label="Owner" className="text-muted">
                      {business.owner_name ?? business.owner_email ?? "—"}
                    </TD>
                    <TD label="Plan">
                      <Badge tone={business.plan_code === "yearly" ? "accent" : "neutral"}>
                        {business.plan_code}
                      </Badge>
                    </TD>
                    <TD label="Status">
                      <StatusBadge status={business.sub_status} />
                    </TD>
                    <TD align="right" label="Sales 30d" className="tnum">
                      {business.sales_count}
                    </TD>
                    <TD align="right" label="Period ends" className="tnum text-muted">
                      {formatShortDate(
                        business.current_period_end ?? business.trial_ends_at ?? null,
                      )}
                    </TD>
                    <TD align="right" label="Actions">
                      <AdminActions business={business} />
                    </TD>
                  </TRow>
                ))}
              </tbody>
            </Table>
          )}
        </div>
      </Card>

      {/* Billing events */}
      <Card>
        <CardPad>
          <CardHeader
            title="Recent billing events"
            description="Billing and admin actions, newest first."
          />
          <ul className="mt-3 space-y-1.5">
            {events.length === 0 && (
              <li className="rounded-xl bg-surface-2 px-3.5 py-3 text-sm text-muted">
                No billing events recorded yet.
              </li>
            )}
            {events.map((event) => (
              <li
                key={event.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-surface-2 px-3.5 py-2.5 text-sm"
              >
                <Badge
                  tone={
                    event.event.includes("suspended") || event.event.includes("failed")
                      ? "negative"
                      : event.event.includes("success")
                        ? "positive"
                        : "neutral"
                  }
                >
                  {event.event}
                </Badge>
                <span className="tnum text-muted">{event.reference ?? "—"}</span>
                <span className="ml-auto text-xs text-faint">
                  {new Date(event.processed_at).toLocaleString("en-NG")}
                </span>
              </li>
            ))}
          </ul>
        </CardPad>
      </Card>
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  footnote,
  tone = "neutral",
  highlight = false,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  footnote?: string;
  tone?: "neutral" | "positive" | "negative";
  highlight?: boolean;
}) {
  const toneClass =
    tone === "positive" ? "text-positive" : tone === "negative" ? "text-negative" : "text-ink";
  return (
    <Card>
      <CardPad>
        <div className="flex items-center gap-2 text-muted">
          <span
            className={`flex size-7 items-center justify-center rounded-lg ${
              highlight ? "bg-accent-soft text-accent-ink" : "bg-surface-2"
            }`}
          >
            {icon}
          </span>
          <p className="text-xs font-medium">{label}</p>
        </div>
        <p className={`tnum mt-2 text-xl font-bold sm:text-2xl ${toneClass}`}>{value}</p>
        {footnote && <p className="mt-0.5 text-xs text-faint">{footnote}</p>}
      </CardPad>
    </Card>
  );
}
