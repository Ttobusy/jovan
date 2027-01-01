import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  HandCoins,
  Link2,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { requireBusiness } from "@/lib/auth";
import { balanceOf } from "@/lib/accounting";
import {
  formatMoney,
  formatRelative,
  formatShortDate,
  overduePhrase,
  whatsappLink,
} from "@/lib/format";
import { can } from "@/lib/permissions";
import { allRows } from "@/lib/supabase/all-rows";
import { createClient } from "@/lib/supabase/server";
import { AccessDenied } from "@/components/ui/access";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardPad } from "@/components/ui/card";
import { MiniStat } from "@/components/ui/stats";
import { PageTabs } from "@/components/ui/page-tabs";
import { EmptyState, ErrorState, PageHeader, PageSkeleton } from "@/components/ui/states";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import {
  AddDebtButton,
  EditDebtButton,
  PayDebtButton,
  RemindButton,
  type DebtMethod,
} from "@/components/debts/debt-dialogs";

export const metadata = { title: "Debts" };

interface DebtRow {
  id: string;
  direction: "receivable" | "payable";
  party_name: string;
  party_phone: string | null;
  source: string;
  source_id: string | null;
  original_amount: number;
  amount_paid: number;
  due_date: string | null;
  status: string;
  notes: string | null;
}

type GroupKey = "overdue" | "soon" | "noDate" | "settled";

const GROUP_TITLES: Record<GroupKey, { title: string; hint: string; tone: "negative" | "warning" | "neutral" | "positive" }> = {
  overdue: { title: "Overdue", hint: "Past the date you agreed", tone: "negative" },
  soon: { title: "Due soon", hint: "In the next 7 days or today", tone: "warning" },
  noDate: { title: "No due date", hint: "Still open, no date set yet", tone: "neutral" },
  settled: { title: "Settled", hint: "Paid in full - kept for your records", tone: "positive" },
};

export default function DebtsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DebtsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function DebtsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const { business, role } = await requireBusiness();
  const direction = params.tab === "payable" ? "payable" : "receivable";

  if (!can(role, "debts.view")) {
    return <AccessDenied />;
  }
  if (business.modules?.debts === false) {
    return (
      <AccessDenied
        title="Debts is switched off"
        description="The business owner can turn Debts back on in Settings → Dashboard & modules."
      />
    );
  }

  const canCreate = can(role, "debts.create");
  const canPay = can(role, "debts.pay");
  const receivable = direction === "receivable";

  const supabase = await createClient();
  const [debtsResult, methodsResult] = await Promise.all([
    allRows(supabase
      .from("debts")
      .select(
        "id, direction, party_name, party_phone, source, source_id, original_amount, amount_paid, due_date, status, notes",
      )
      .eq("business_id", business.id)
      .eq("direction", direction)
      .is("voided_at", null)
      .order("due_date", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false })
      .order("id")),
    supabase
      .from("payment_methods")
      .select("id, name, kind")
      .eq("business_id", business.id)
      .eq("enabled", true)
      .neq("kind", "credit")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
  ]);

  if (debtsResult.error) {
    return (
      <ErrorState
        title="Could not load debts"
        description={debtsResult.error.message}
        action={
          <Button href="/debts" variant="secondary">
            Try again
          </Button>
        }
      />
    );
  }

  const currency = business.currency;
  const symbol = business.currency_symbol ?? null;
  const money = (value: number) => formatMoney(value, { currency, symbol });

  const rows: DebtRow[] = (debtsResult.data ?? []).map((row) => ({
    id: String(row.id),
    direction: row.direction === "payable" ? "payable" : "receivable",
    party_name: String(row.party_name),
    party_phone: row.party_phone === null ? null : String(row.party_phone),
    source: String(row.source ?? "manual"),
    source_id: row.source_id === null ? null : String(row.source_id),
    original_amount: Number(row.original_amount ?? 0),
    amount_paid: Number(row.amount_paid ?? 0),
    due_date: row.due_date === null ? null : String(row.due_date),
    status: String(row.status ?? "open"),
    notes: row.notes === null ? null : String(row.notes),
  }));

  const now = new Date().getTime();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const inSevenDays = now + 7 * 86_400_000;

  const groups: Record<GroupKey, DebtRow[]> = {
    overdue: [],
    soon: [],
    noDate: [],
    settled: [],
  };

  for (const row of rows) {
    const balance = balanceOf(row.original_amount, row.amount_paid);
    if (row.status === "settled" || balance <= 0.005) {
      groups.settled.push(row);
      continue;
    }
    if (!row.due_date) {
      groups.noDate.push(row);
      continue;
    }
    const dueMs = new Date(row.due_date).getTime();
    if (dueMs < startOfToday.getTime()) groups.overdue.push(row);
    else if (dueMs <= inSevenDays) groups.soon.push(row);
    else groups.noDate.push(row);
  }

  const openRows = [...groups.overdue, ...groups.soon, ...groups.noDate];
  const outstanding = openRows.reduce(
    (sum, row) => sum + balanceOf(row.original_amount, row.amount_paid),
    0,
  );
  const overdueTotal = groups.overdue.reduce(
    (sum, row) => sum + balanceOf(row.original_amount, row.amount_paid),
    0,
  );
  const soonTotal = groups.soon.reduce(
    (sum, row) => sum + balanceOf(row.original_amount, row.amount_paid),
    0,
  );

  const methods: DebtMethod[] =
    (methodsResult.data ?? []).length > 0
      ? (methodsResult.data ?? []).map((m) => ({
          id: String(m.id),
          name: String(m.name),
          kind: String(m.kind ?? "cash"),
        }))
      : [
          { id: "cash", name: "Cash", kind: "cash" },
          { id: "transfer", name: "Transfer", kind: "transfer" },
          { id: "pos", name: "POS", kind: "pos" },
        ];

  return (
    <>
      <PageHeader
        title="Debts"
        description={
          receivable
            ? "Money customers and others still owe you. Send a reminder or record a payment when it lands."
            : "Money you still owe suppliers or others. Record each payment as you make it."
        }
        actions={canCreate ? <AddDebtButton direction={direction} symbol={symbol} /> : undefined}
      />

      <PageTabs
        current={direction}
        tabs={[
          { key: "receivable", label: "Money owed to me", href: "/debts?tab=receivable" },
          { key: "payable", label: "Money I owe", href: "/debts?tab=payable" },
        ]}
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat
          label={receivable ? "Total owed to me" : "Total I owe"}
          value={money(outstanding)}
          hint={`${openRows.length} open ${openRows.length === 1 ? "balance" : "balances"}`}
          tone={receivable ? "positive" : "negative"}
          icon={
            receivable ? (
              <ArrowDownLeft className="size-4" />
            ) : (
              <ArrowUpRight className="size-4" />
            )
          }
        />
        <MiniStat
          label="Overdue"
          value={money(overdueTotal)}
          hint={`${groups.overdue.length} past their date`}
          tone={overdueTotal > 0 ? "negative" : "positive"}
          icon={<CalendarClock className="size-4" />}
        />
        <MiniStat
          label="Due soon"
          value={money(soonTotal)}
          hint="Today or in the next 7 days"
          tone={soonTotal > 0 ? "warning" : "positive"}
        />
        <MiniStat
          label="Settled"
          value={String(groups.settled.length)}
          hint="Paid in full, kept on file"
          tone="positive"
          icon={<CheckCircle2 className="size-4" />}
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={<HandCoins className="size-5" />}
          title={receivable ? "Nobody owes you right now" : "Nothing left to pay"}
          description={
            receivable
              ? "When you sell on credit or record money someone owes you, it shows up here with a one-tap WhatsApp reminder."
              : "When you restock on credit or add money you owe a supplier, it shows up here so you can tick it off as you pay."
          }
          action={
            canCreate ? (
              <AddDebtButton direction={direction} symbol={symbol} />
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-5">
          {(["overdue", "soon", "noDate", "settled"] as GroupKey[]).map((key) => {
            const groupRows = groups[key];
            if (groupRows.length === 0) return null;
            const meta = GROUP_TITLES[key];
            const groupTotal = groupRows.reduce(
              (sum, row) => sum + balanceOf(row.original_amount, row.amount_paid),
              0,
            );
            const isSettled = key === "settled";

            return (
              <Card key={key} className="overflow-hidden">
                <CardPad className="pb-3">
                  <CardHeader
                    title={
                      <span className="inline-flex items-center gap-2">
                        {meta.title}
                        <Badge tone={meta.tone}>{groupRows.length}</Badge>
                      </span>
                    }
                    description={meta.hint}
                    action={
                      <span className="tnum text-sm font-bold">
                        {isSettled ? "—" : money(groupTotal)}
                      </span>
                    }
                  />
                </CardPad>

                <Table>
                  <THead>
                    <TH>{receivable ? "Who owes you" : "Who you owe"}</TH>
                    <TH align="right">Original</TH>
                    <TH align="right">Paid</TH>
                    <TH align="right">Balance</TH>
                    <TH>Due</TH>
                    <TH>Where it came from</TH>
                    <TH align="right">Actions</TH>
                  </THead>
                  <tbody>
                    {groupRows.map((row) => {
                      const balance = balanceOf(row.original_amount, row.amount_paid);
                      const isOverdue = key === "overdue";
                      const reminderMessage = [
                        `Hello ${row.party_name},`,
                        "",
                        `This is a friendly reminder from ${business.name}.`,
                        `You still owe ${money(balance)}${
                          row.due_date ? ` (due ${formatShortDate(row.due_date)})` : ""
                        }.`,
                        "",
                        "Thank you!",
                      ].join("\n");
                      const waHref = whatsappLink(row.party_phone, reminderMessage);

                      return (
                        <TRow key={row.id} className={isSettled ? "opacity-75" : undefined}>
                          <TD label={receivable ? "Who owes you" : "Who you owe"}>
                            <span className="font-semibold">{row.party_name}</span>
                            {row.notes && (
                              <span className="mt-0.5 block text-xs text-muted">
                                {row.notes}
                              </span>
                            )}
                          </TD>
                          <TD align="right" label="Original" className="tnum text-muted">
                            {money(row.original_amount)}
                          </TD>
                          <TD align="right" label="Paid" className="tnum text-muted">
                            {money(row.amount_paid)}
                          </TD>
                          <TD align="right" label="Balance" className="tnum">
                            <span
                              className={
                                isSettled
                                  ? "font-semibold text-positive"
                                  : isOverdue
                                    ? "font-bold text-negative"
                                    : "font-bold text-ink"
                              }
                            >
                              {money(isSettled ? 0 : balance)}
                            </span>
                            <span className="mt-1 block">
                              {isOverdue ? (
                                <Badge tone="negative">Overdue</Badge>
                              ) : row.status === "partial" && !isSettled ? (
                                <StatusBadge status="partial" />
                              ) : isSettled ? (
                                <StatusBadge status="settled" />
                              ) : (
                                <StatusBadge status="open" />
                              )}
                            </span>
                          </TD>
                          <TD label="Due" className="whitespace-nowrap text-muted">
                            {row.due_date ? (
                              <>
                                <span className="block font-medium text-ink">
                                  {formatShortDate(row.due_date)}
                                </span>
                                <span
                                  className={
                                    isOverdue ? "block text-xs font-semibold text-negative" : "block text-xs"
                                  }
                                >
                                  {isOverdue
                                    ? overduePhrase(row.due_date)
                                    : formatRelative(row.due_date)}
                                </span>
                              </>
                            ) : (
                              <span className="text-xs text-faint">No due date</span>
                            )}
                          </TD>
                          <TD label="Where it came from" className="text-muted">
                            {row.source === "sale" && row.source_id ? (
                              <Link
                                href={`/sales/${row.source_id}`}
                                className="inline-flex items-center gap-1 font-semibold text-accent-ink hover:underline"
                              >
                                <Link2 className="size-3" aria-hidden />
                                From a sale
                              </Link>
                            ) : row.source === "purchase" ? (
                              "Stock purchase"
                            ) : (
                              "Added manually"
                            )}
                          </TD>
                          <TD align="right" label="Actions">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {!isSettled && receivable && (
                                <RemindButton
                                  href={row.party_phone ? waHref : null}
                                  disabled={!row.party_phone}
                                />
                              )}
                              {!isSettled && canPay && (
                                <PayDebtButton
                                  debt={{
                                    id: row.id,
                                    party_name: row.party_name,
                                    balance,
                                    direction,
                                  }}
                                  symbol={symbol}
                                  methods={methods}
                                />
                              )}
                              {!isSettled && canCreate && (
                                <EditDebtButton
                                  debt={{
                                    id: row.id,
                                    party_name: row.party_name,
                                    party_phone: row.party_phone,
                                    due_date: row.due_date,
                                    notes: row.notes,
                                  }}
                                />
                              )}
                              {isSettled && <StatusBadge status="settled" />}
                            </div>
                          </TD>
                        </TRow>
                      );
                    })}
                  </tbody>
                </Table>
              </Card>
            );
          })}
        </div>
      )}

    </>
  );
}
