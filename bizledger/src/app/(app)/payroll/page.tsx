import { Users } from "lucide-react";
import { requireBusiness } from "@/lib/auth";
import { periodName } from "@/lib/bot/propose";
import { currentPeriod } from "@/lib/bot/range";
import { formatDate, formatMoney, whatsappLink } from "@/lib/format";
import { dateOnly } from "@/lib/period";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { AdjustDialog, PayDialog, PrepareButton, StaffDialog, type PayItem, type Staff } from "@/components/payroll/payroll-ui";
import { AccessDenied } from "@/components/ui/access";
import { Card, CardHeader, CardPad } from "@/components/ui/card";
import { EmptyState, ErrorState, PageHeader } from "@/components/ui/states";

export const metadata = { title: "Payroll" };

export default async function PayrollPage() {
  const { business, role } = await requireBusiness();
  if (!can(role, "payroll.manage")) return <AccessDenied />;
  const db = await createClient();
  const period = currentPeriod();
  const currency = business.currency;
  const money = (n: number) => formatMoney(n, { currency });

  const [staffRes, runsRes, methodsRes] = await Promise.all([
    db.from("employees").select("id, name, job_title, phone, salary").eq("business_id", business.id).eq("is_active", true).order("name"),
    db.from("payroll_runs").select("id, period, status, total_paid, method_name, paid_at").eq("business_id", business.id).order("period", { ascending: false }).limit(24),
    db.from("payment_methods").select("name, kind").eq("business_id", business.id).eq("enabled", true),
  ]);
  if (staffRes.error || runsRes.error)
    return <ErrorState title="Payroll could not be loaded" description="Refresh the page. Your records are safe." />;

  const staff = (staffRes.data ?? []).map((s) => ({ ...s, salary: Number(s.salary) })) as Staff[];
  const runs = runsRes.data ?? [];
  const run = runs.find((r) => String(r.period).slice(0, 7) === period.slice(0, 7));
  const past = runs.filter((r) => r !== run && r.status === "paid");
  const { data: itemRows } = run
    ? await db.from("payroll_items").select("id, name, job_title, base, bonus, deduction, note, net, employee_id").eq("run_id", run.id).order("name")
    : { data: [] };
  const items = (itemRows ?? []).map((i) => ({ ...i, base: Number(i.base), bonus: Number(i.bonus), deduction: Number(i.deduction), net: Number(i.net) })) as Array<PayItem & { employee_id: string }>;
  const total = items.reduce((a, i) => a + i.net, 0);
  const month = periodName(period);
  const paid = run?.status === "paid";
  const missing = run && !paid && staff.some((s) => !items.some((i) => i.employee_id === s.id));
  const methods = (methodsRes.data ?? []).filter((m) => m.kind !== "credit").map((m) => String(m.name));

  return (
    <>
      <PageHeader title="Payroll" description="Work out what everyone is due, pay them from your bank, then mark it paid." actions={<StaffDialog>Add staff</StaffDialog>} />

      {staff.length === 0 && items.length === 0 ? (
        <EmptyState icon={<Users className="size-5" />} title="Add the people you pay" description="Enter each person's name and monthly pay once. Every month after that, payroll is one tap." action={<StaffDialog>Add staff</StaffDialog>} />
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
          <section aria-label={`${month} payroll`} className="rounded-2xl bg-field p-4 sm:p-6">
            {!run ? (
              <div className="space-y-4 text-white">
                <h2 className="font-display text-xl font-semibold">{month} hasn&apos;t been started</h2>
                <p>{money(staff.reduce((a, s) => a + s.salary, 0))} for {staff.length} {staff.length === 1 ? "person" : "people"}, before any bonuses or deductions.</p>
                <div className="[&_button]:bg-paper [&_button]:text-slip-ink"><PrepareButton label={`Prepare ${month}`} /></div>
              </div>
            ) : (
              <>
                <div className="slip px-4 pt-5 tnum text-sm sm:px-6">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-display text-xl font-semibold">{month}</h2>
                    {paid && <span className="stamp text-lg">Paid</span>}
                  </div>
                  <ul className="mt-4 divide-y divide-dashed divide-[#a9b8b0]">
                    {items.map((i) => {
                      const phone = staff.find((s) => s.id === i.employee_id)?.phone;
                      return (
                        <li key={i.id} className="py-3">
                          <p className="leader text-base"><span className="font-sans font-semibold">{i.name}</span><i aria-hidden /><span className="font-medium">{money(i.net)}</span></p>
                          <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 text-[13px] text-[#4c6157]">
                            <span>
                              Base {money(i.base)}{i.bonus > 0 && `, bonus ${money(i.bonus)}`}{i.deduction > 0 && `, less ${money(i.deduction)}`}{i.note && ` (${i.note})`}
                            </span>
                            {!paid ? (
                              <AdjustDialog item={i} currency={currency} />
                            ) : phone ? (
                              <a className="inline-flex h-11 items-center font-sans text-sm font-semibold text-[#0b5a3e] underline underline-offset-4" target="_blank" rel="noreferrer"
                                href={whatsappLink(phone, `Hello ${i.name}, your ${month} pay from ${business.name}:\nBase: ${money(i.base)}\nBonus: ${money(i.bonus)}\nDeductions: ${money(i.deduction)}\nTake-home: ${money(i.net)}`)}>
                                WhatsApp payslip
                              </a>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="leader border-t-2 border-[#10231c] pb-2 pt-3 text-lg font-medium">Total<i aria-hidden /><span>{money(paid ? Number(run.total_paid) : total)}</span></p>
                </div>
                {paid ? (
                  <p className="mt-4 text-white">Paid by {run.method_name ?? "transfer"} on {formatDate(run.paid_at)} and added to your expenses.</p>
                ) : (
                  <div className="mt-4 flex flex-wrap items-start gap-3 [&_button]:bg-paper [&_button]:text-slip-ink">
                    <PayDialog runId={run.id} total={money(total)} today={dateOnly()} methods={methods.length ? methods : ["Transfer", "Cash"]} />
                    {missing && <PrepareButton label="Include new staff" />}
                  </div>
                )}
              </>
            )}
          </section>

          <div className="space-y-5">
            <Card><CardPad>
              <CardHeader title="Staff" description={`${staff.length} on the payroll`} />
              <ul className="mt-2 divide-y divide-border">
                {staff.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 py-2">
                    <div className="min-w-0 flex-1"><p className="truncate font-medium">{s.name}</p><p className="truncate text-sm text-muted">{s.job_title ?? "No role set"}</p></div>
                    <span className="tnum text-sm">{money(s.salary)}</span>
                    <StaffDialog staff={s}>Edit</StaffDialog>
                  </li>
                ))}
              </ul>
            </CardPad></Card>
            {past.length > 0 && (
              <Card><CardPad>
                <CardHeader title="Past months" />
                <ul className="mt-2 space-y-2">{past.map((r) => <li key={r.id} className="leader text-sm">{periodName(String(r.period))}<i aria-hidden /><span className="tnum font-medium">{money(Number(r.total_paid))}</span></li>)}</ul>
              </CardPad></Card>
            )}
            <p className="text-sm text-muted">BizLedger does not calculate PAYE, pension or NHF. Enter what your accountant gives you under deductions.</p>
          </div>
        </div>
      )}
    </>
  );
}
