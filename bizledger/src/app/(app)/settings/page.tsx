import { COMPANY } from "@/content/company";
import { Suspense } from "react";
import Link from "next/link";
import { requireBusiness } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { pageMeta } from "@/lib/seo";
import { JovanLink } from "@/components/marketing/jovan-link";
import { linkedStore } from "@/lib/store";
import { PLANS, TRIAL_DAYS, planByCode } from "@/lib/plans";
import { formatDate } from "@/lib/format";
import { BusinessForm, type BusinessSettingsData } from "@/components/settings/business-form";
import { CatalogueEditor, type CategoryItem, type MethodItem, type UnitItem } from "@/components/settings/catalogue-editor";
import { DashboardCardsForm, ModulesForm } from "@/components/settings/modules-form";
import { TeamForms } from "@/components/settings/team-forms";
import { ProfileForm } from "@/components/settings/profile-form";
import { Card, CardHeader, CardPad } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AccessDenied } from "@/components/ui/access";
import { PageSkeleton } from "@/components/ui/states";

export const metadata = pageMeta(
  "Settings",
  "Manage your business details, modules, catalogue and account.",
  "/settings",
);

type Tab = "business" | "modules" | "catalogue" | "profile" | "billing" | "team";

const TABS: { key: Tab; label: string; ownerOnly?: boolean }[] = [
  { key: "business", label: "Business" },
  { key: "modules", label: "Modules", ownerOnly: true },
  { key: "catalogue", label: "Catalogue", ownerOnly: true },
  { key: "team", label: "Team" },
  { key: "billing", label: "Billing", ownerOnly: true },
  { key: "profile", label: "Your account" },
];

export default function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SettingsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function SettingsContent({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab: tabParam } = await searchParams;
  const { business, profile, role, memberships, user } = await requireBusiness();

  const requested = (tabParam ?? "") as Tab;
  const canSettingsView = can(role, "settings.view");
  const canEdit = can(role, "settings.edit");
  const canModules = can(role, "settings.modules");
  const canTeam = can(role, "team.view");
  const canBilling = can(role, "billing.view");

  const allowed = TABS.filter((t) => {
    if (t.key === "profile") return true;
    if (t.key === "billing") return canBilling;
    if (t.key === "team") return canTeam;
    if (t.key === "modules" || t.key === "catalogue") return canSettingsView;
    if (t.key === "business") return canSettingsView;
    return false;
  });

  const tab: Tab = allowed.some((t) => t.key === requested)
    ? requested
    : (allowed[0]?.key ?? "profile");

  const supabase = await createClient();

  // Load only what the active tab needs.
  let categories: CategoryItem[] = [];
  let units: UnitItem[] = [];
  let methods: MethodItem[] = [];
  let teamMembers: Array<{ user_id: string; role: string; full_name: string | null; email: string | null }> = [];
  let sub: { plan: string | null; status: string | null; trial_ends_at: string | null; current_period_end: string | null } | null = null;

  if (tab === "catalogue") {
    const [catRes, unitRes, methodRes] = await Promise.all([
      supabase.from("categories").select("id, name, kind, archived").eq("business_id", business.id).order("kind").order("name"),
      supabase.from("units").select("id, name").eq("business_id", business.id).order("name"),
      supabase.from("payment_methods").select("id, name, kind, enabled").eq("business_id", business.id).order("sort_order").order("name"),
    ]);
    categories = (catRes.data ?? []).map((r) => ({ id: String(r.id), name: String(r.name), kind: String(r.kind), archived: Boolean(r.archived) }));
    units = (unitRes.data ?? []).map((r) => ({ id: String(r.id), name: String(r.name) }));
    methods = (methodRes.data ?? []).map((r) => ({ id: String(r.id), name: String(r.name), kind: String(r.kind), enabled: Boolean(r.enabled) }));
  }

  if (tab === "team") {
    const { data: members } = await supabase
      .from("business_members")
      .select("user_id, role")
      .eq("business_id", business.id)
      .order("created_at", { ascending: true });
    const userIds = (members ?? []).map((m) => String(m.user_id));
    const { data: profiles } = userIds.length
      ? await supabase.from("profiles").select("id, full_name, email").in("id", userIds)
      : { data: [] as Array<{ id: string; full_name: string | null; email: string | null }> };
    const profileById = new Map((profiles ?? []).map((p) => [String(p.id), p]));
    teamMembers = (members ?? []).map((m) => {
      const p = profileById.get(String(m.user_id));
      return {
        user_id: String(m.user_id),
        role: String(m.role),
        full_name: p?.full_name ?? null,
        email: p?.email ?? null,
      };
    });
  }

  let store: string | null = null;
  if (tab === "billing") {
    store = await linkedStore(business.id);
    const { data } = await supabase
      .from("subscriptions")
      .select("plan:plan_code, status, trial_ends_at, current_period_end")
      .eq("business_id", business.id)
      .maybeSingle();
    sub = data
      ? {
          plan: data.plan ?? null,
          status: data.status ?? null,
          trial_ends_at: data.trial_ends_at ?? null,
          current_period_end: data.current_period_end ?? null,
        }
      : null;
  }

  const businessData: BusinessSettingsData = {
    id: business.id,
    name: business.name,
    currency: business.currency,
    currency_symbol: business.currency_symbol ?? null,
    tax_rate: Number(business.tax_rate ?? 0),
    brand_color: business.brand_color ?? "#0B2545",
    logo_url: business.logo_url ?? null,
    receipt_footer: business.receipt_footer ?? null,
    status: business.status,
    trial_ends_at: business.trial_ends_at ?? null,
  };

  const membershipItems = memberships.map((m) => ({
    name: m.business.name,
    role: m.role,
  }));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Settings</h1>
        <p className="mt-1 text-sm text-muted">Manage your business, your catalogue and your account.</p>
      </div>

      <div className="overflow-x-auto">
        <div className="flex min-w-max gap-1 rounded-2xl border border-border bg-surface p-1">
          {allowed.map((t) => {
            const active = t.key === tab;
            return (
              <Link
                key={t.key}
                href={`/settings?tab=${t.key}`}
                className={[
                  "rounded-xl px-3 py-2 text-sm font-semibold transition-colors",
                  active ? "bg-field text-white" : "text-muted hover:bg-surface-2 hover:text-ink",
                ].join(" ")}
                aria-current={active ? "page" : undefined}
              >
                {t.label}
              </Link>
            );
          })}
        </div>
      </div>

      {tab === "business" && (canSettingsView ? <BusinessForm business={businessData} canEdit={canEdit} /> : <AccessDenied />)}

      {tab === "modules" && (canSettingsView ? (
        <div className="space-y-5">
          <ModulesForm modules={business.modules} canEdit={canModules} />
          <DashboardCardsForm cards={business.dashboard_cards ?? []} modules={business.modules} canEdit={canModules} />
        </div>
      ) : <AccessDenied />)}

      {tab === "catalogue" && (canSettingsView ? (
        <CatalogueEditor categories={categories} units={units} methods={methods} canEdit={canEdit} />
      ) : <AccessDenied />)}

      {tab === "team" && (canTeam ? (
        <Card className="mx-auto max-w-3xl">
          <CardPad className="space-y-4">
            <CardHeader
              title="Team"
              description="People who can access this business. Each person signs in with their own account."
            />
            <ul className="divide-y divide-border">
              {teamMembers.map((m) => {
                const isYou = m.user_id === user.id;
                return (
                  <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {m.full_name || m.email || "Team member"} {isYou ? <span className="text-faint">(you)</span> : null}
                      </p>
                      <p className="truncate text-xs text-muted">{m.email ?? "No email on file"}</p>
                    </div>
                    <Badge tone={m.role === "owner" ? "accent" : m.role === "manager" ? "neutral" : "warning"}>
                      {m.role === "owner" ? "Owner" : m.role === "manager" ? "Manager" : "Sales staff"}
                    </Badge>
                  </li>
                );
              })}
              {teamMembers.length === 0 && <li className="py-3 text-sm text-muted">No team members found.</li>}
            </ul>
            {can(role, "team.manage") && <TeamForms members={teamMembers.filter((m) => m.role !== "owner")} />}
            {!can(role, "team.manage") && (
              <p className="text-xs text-muted">Only the owner can add or change team members.</p>
            )}
          </CardPad>
        </Card>
      ) : <AccessDenied />)}

      {tab === "billing" && (canBilling ? (
        <div className="mx-auto max-w-3xl space-y-5">
          <Card>
            <CardPad className="space-y-4">
              <CardHeader title="Plan & billing" description="Your plan and trial status." />
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-surface-2 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-faint">Current status</p>
                  <p className="mt-1 text-base font-semibold capitalize">{sub?.status ?? business.status ?? "trial"}</p>
                  <p className="mt-1 text-sm text-muted">
                    Plan: {planByCode(sub?.plan)?.name ?? (sub?.plan ? sub.plan : "Not selected")}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface-2 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-faint">Trial / period</p>
                  <p className="mt-1 text-sm text-muted">
                    {store
                      ? `Free while ${store} is connected`
                      : sub?.trial_ends_at
                      ? `Trial ends ${formatDate(sub.trial_ends_at)}`
                      : business.trial_ends_at
                        ? `Trial ends ${formatDate(business.trial_ends_at)}`
                        : `${TRIAL_DAYS}-day free trial`}
                  </p>
                  {sub?.current_period_end && (
                    <p className="mt-1 text-sm text-muted">Current period ends {formatDate(sub.current_period_end)}</p>
                  )}
                </div>
              </div>

              <div className="rounded-xl bg-slip-mint p-4 text-sm leading-relaxed text-slip-ink">
                <p className="font-semibold">Free with a JOVAN store</p>
                <p className="mt-1">
                  While your JOVAN store is connected to this business you do not pay, even after your trial date.{" "}
                  <Link href="/connect" className="font-semibold underline underline-offset-4">Connect it</Link>, or{" "}
                  <JovanLink className="font-semibold underline underline-offset-4">open your store on JOVAN</JovanLink>.
                </p>
              </div>

              <div className="rounded-xl border border-border bg-surface-2 p-4 text-sm text-muted">
                <p className="font-semibold text-ink">Online payments are not set up yet.</p>
                <p className="mt-1">
                  You can use BizLedger during your trial. When online billing is ready, you&apos;ll be able to pay from here.
                  For now, contact support if you need help with your plan.
                </p>
                <div className="mt-3">
                  <Button href={`mailto:${COMPANY.email}`} variant="secondary" size="sm">
                    Contact support
                  </Button>
                </div>
              </div>
            </CardPad>
          </Card>

          <Card>
            <CardPad className="space-y-3">
              <CardHeader title="Plans" description="Same features on both plans. The only difference is billing period." />
              <div className="grid gap-3 sm:grid-cols-2">
                {PLANS.map((p) => (
                  <div key={p.code} className="rounded-xl border border-border p-4">
                    <p className="font-semibold">{p.name}</p>
                    <p className="mt-1 text-2xl font-bold">₦{p.naira.toLocaleString("en-NG")}</p>
                    <p className="text-sm text-muted">/{p.interval === "monthly" ? "month" : "year"}</p>
                    <p className="mt-2 text-sm text-muted">{p.blurb}</p>
                  </div>
                ))}
              </div>
            </CardPad>
          </Card>
        </div>
      ) : <AccessDenied />)}

      {tab === "profile" && (
        <ProfileForm
          fullName={profile.full_name ?? null}
          email={user.email ?? null}
          phone={profile.phone ?? null}
          memberships={membershipItems}
          accountId={user.id}
        />
      )}
    </div>
  );
}
