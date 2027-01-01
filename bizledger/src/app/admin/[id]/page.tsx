import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Building2, CreditCard, Mail, Users } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { formatShortDate } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardHeader, CardPad } from "@/components/ui/card";
import { PageSkeleton } from "@/components/ui/states";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { AdminActions } from "@/components/admin/admin-actions";
import { Suspense } from "react";

export const metadata = { title: "Business detail" };

interface Params {
  id: string;
}

export default function AdminBusinessPage({
  params,
}: {
  params: Promise<Params>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BusinessDetail params={params} />
    </Suspense>
  );
}

async function BusinessDetail({ params }: { params: Promise<Params> }) {
  const { id } = await params;
  const user = await requireUser();

  const admin = createAdminClient();

  // Re-verify the caller here too - the layout guard is not the boundary.
  const { data: me } = await admin
    .from("profiles")
    .select("is_super_admin")
    .eq("id", user.id)
    .maybeSingle();
  if (!me?.is_super_admin) notFound();

  const [business, subscription, members, salesCount, expenseCount, recentSales, events] =
    await Promise.all([
      admin
        .from("businesses")
        .select("id, name, status, created_at, owner_id, template, currency, logo_url")
        .eq("id", id)
        .maybeSingle(),
      admin.from("subscriptions").select("*").eq("business_id", id).maybeSingle(),
      admin
        .from("business_members")
        .select("role, created_at, user_id, profiles:user_id(email, full_name)")
        .eq("business_id", id),
      admin
        .from("sales")
        .select("id", { count: "exact", head: true })
        .eq("business_id", id),
      admin
        .from("expenses")
        .select("id", { count: "exact", head: true })
        .eq("business_id", id),
      admin
        .from("sales")
        .select("invoice_no, total, payment_status, sold_at, status")
        .eq("business_id", id)
        .order("sold_at", { ascending: false })
        .limit(8),
      admin
        .from("billing_events")
        .select("id, event, reference, processed_at")
        .eq("business_id", id)
        .order("processed_at", { ascending: false })
        .limit(12),
    ]);

  const biz = business.data;
  if (!biz) notFound();

  const owner = await admin
    .from("profiles")
    .select("email, full_name, phone")
    .eq("id", biz.owner_id)
    .maybeSingle();

  const sub = subscription.data;

  return (
    <div className="space-y-6">
      <Link
        href="/admin"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" />
        All businesses
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-field text-lg font-bold text-white">
            {biz.name.slice(0, 1).toUpperCase()}
          </span>
          <div>
            <h1 className="page-title">{biz.name}</h1>
            <p className="mt-1 text-sm text-muted">
              {biz.template} · joined {formatShortDate(biz.created_at)} ·{" "}
              {members.data?.length ?? 0} member
              {(members.data?.length ?? 0) === 1 ? "" : "s"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={sub?.status ?? biz.status} />
          <Badge tone="navy">{biz.currency ?? "NGN"}</Badge>
        </div>
      </div>

      <AdminActions
        business={{ id: biz.id, name: biz.name, status: biz.status }}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Owner */}
        <Card>
          <CardPad>
            <CardHeader title="Owner" />
            <ul className="mt-3 space-y-2.5 text-sm">
              <li className="flex items-center gap-2.5">
                <Mail className="size-4 shrink-0 text-faint" />
                <span className="truncate">{owner.data?.email ?? "—"}</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Users className="size-4 shrink-0 text-faint" />
                {owner.data?.full_name ?? "No name set"}
              </li>
            </ul>
          </CardPad>
        </Card>

        {/* Subscription */}
        <Card>
          <CardPad>
            <CardHeader title="Subscription" />
            <ul className="mt-3 space-y-2.5 text-sm">
              <li className="flex items-center justify-between gap-2">
                <span className="text-muted">Plan</span>
                <Badge tone="accent">{sub?.plan_code ?? "trial"}</Badge>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span className="text-muted">Status</span>
                <StatusBadge status={sub?.status ?? "trial"} />
              </li>
              <li className="flex items-center justify-between gap-2">
                <span className="text-muted">Amount</span>
                <span className="tnum font-medium">
                  {sub && Number(sub.amount) > 0 ? `₦${Number(sub.amount).toLocaleString("en-NG")}` : "—"}
                </span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span className="text-muted">Period ends</span>
                <span className="tnum">
                  {formatShortDate(sub?.current_period_end ?? sub?.trial_ends_at ?? null)}
                </span>
              </li>
              <li className="flex items-center gap-2 pt-1 text-xs text-faint">
                <CreditCard className="size-3.5" />
                <span className="truncate">
                  {sub?.paystack_customer_code ?? "No Paystack customer yet"}
                </span>
              </li>
            </ul>
          </CardPad>
        </Card>

        {/* Activity */}
        <Card>
          <CardPad>
            <CardHeader title="Activity" />
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-surface-2 p-3.5">
                <p className="text-xs text-muted">Sales</p>
                <p className="tnum mt-1 text-xl font-bold">{salesCount.count ?? 0}</p>
              </div>
              <div className="rounded-xl bg-surface-2 p-3.5">
                <p className="text-xs text-muted">Expenses</p>
                <p className="tnum mt-1 text-xl font-bold">{expenseCount.count ?? 0}</p>
              </div>
            </div>
            <p className="mt-3 flex items-center gap-2 text-xs text-faint">
              <Building2 className="size-3.5" />
              Template: {biz.template ?? "not set"}
            </p>
          </CardPad>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Members */}
        <Card>
          <CardPad>
            <CardHeader title="Team" description="Everyone with access to this biz." />
          </CardPad>
          <div className="px-2 pb-2">
            <Table>
              <THead>
                <TH>Name</TH>
                <TH>Email</TH>
                <TH>Role</TH>
                <TH align="right">Joined</TH>
              </THead>
              <tbody>
                {(members.data ?? []).map((member) => {
                  const profile = Array.isArray(member.profiles)
                    ? member.profiles[0]
                    : member.profiles;
                  return (
                    <TRow key={member.user_id}>
                      <TD label="Name" className="font-medium">
                        {(profile as { full_name?: string } | null)?.full_name ?? "—"}
                      </TD>
                      <TD label="Email" className="text-muted">
                        <span className="block max-w-[14rem] truncate">
                          {(profile as { email?: string } | null)?.email ?? "—"}
                        </span>
                      </TD>
                      <TD label="Role">
                        <Badge
                          tone={member.role === "owner" ? "navy" : member.role === "manager" ? "accent" : "neutral"}
                        >
                          {member.role}
                        </Badge>
                      </TD>
                      <TD align="right" label="Joined" className="tnum text-muted">
                        {formatShortDate(member.created_at)}
                      </TD>
                    </TRow>
                  );
                })}
              </tbody>
            </Table>
          </div>
        </Card>

        {/* Recent sales + billing events stacked */}
        <div className="space-y-4">
          <Card>
            <CardPad>
              <CardHeader title="Recent sales" />
              <ul className="mt-3 space-y-2 text-sm">
                {(recentSales.data ?? []).length === 0 && (
                  <li className="text-muted">No sales recorded yet.</li>
                )}
                {(recentSales.data ?? []).map((sale) => (
                  <li
                    key={sale.invoice_no + sale.sold_at}
                    className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3.5 py-2.5"
                  >
                    <span className="tnum font-medium">{sale.invoice_no}</span>
                    <span className="tnum text-muted">
                      {Number(sale.total).toLocaleString("en-NG")}
                    </span>
                    <StatusBadge
                      status={sale.status === "void" ? "void" : sale.payment_status}
                    />
                  </li>
                ))}
              </ul>
            </CardPad>
          </Card>

          <Card>
            <CardPad>
              <CardHeader title="Billing history" />
              <ul className="mt-3 space-y-1.5 text-sm">
                {(events.data ?? []).length === 0 && (
                  <li className="text-muted">No billing events for this biz.</li>
                )}
                {(events.data ?? []).map((event) => (
                  <li
                    key={event.id}
                    className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3.5 py-2"
                  >
                    <span className="font-medium">{event.event}</span>
                    <span className="tnum truncate text-xs text-faint">
                      {event.reference ?? ""}
                    </span>
                    <span className="shrink-0 text-xs text-faint">
                      {formatShortDate(event.processed_at)}
                    </span>
                  </li>
                ))}
              </ul>
            </CardPad>
          </Card>
        </div>
      </div>
    </div>
  );
}
