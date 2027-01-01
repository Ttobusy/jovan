"use client";

import { useActionState, useState } from "react";
import { adjustPayAction, payPayrollAction, preparePayrollAction, removeEmployeeAction, saveEmployeeAction, type PayrollState } from "@/actions/payroll";
import { formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";

const initial: PayrollState = {};
export interface Staff { id: string; name: string; job_title: string | null; phone: string | null; salary: number }
export interface PayItem { id: string; name: string; job_title: string | null; base: number; bonus: number; deduction: number; note: string | null; net: number }

export function StaffDialog({ staff, children }: { staff?: Staff; children: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(async (prev: PayrollState, form: FormData) => {
    const result = await saveEmployeeAction(prev, form);
    if (!result.error) setOpen(false);
    return result;
  }, initial);
  return (
    <>
      <Button variant={staff ? "ghost" : "secondary"} onClick={() => setOpen(true)} aria-label={staff ? `Edit ${staff.name}` : undefined}>{children}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={staff ? `Edit ${staff.name}` : "Add staff"}>
        <form action={action} className="space-y-4">
          {staff && <input type="hidden" name="id" value={staff.id} />}
          <Field label="Full name" htmlFor="s-name"><Input id="s-name" name="name" required maxLength={120} defaultValue={staff?.name} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Role" htmlFor="s-job" hint="Optional"><Input id="s-job" name="job_title" maxLength={80} defaultValue={staff?.job_title ?? ""} /></Field>
            <Field label="Monthly pay" htmlFor="s-pay"><Input id="s-pay" name="salary" required inputMode="decimal" defaultValue={staff?.salary} /></Field>
          </div>
          <Field label="WhatsApp number" htmlFor="s-phone" hint="Optional, for payslips"><Input id="s-phone" name="phone" type="tel" defaultValue={staff?.phone ?? ""} /></Field>
          {state.error && <FormMessage>{state.error}</FormMessage>}
          <Button type="submit" block loading={pending}>Save</Button>
        </form>
        {staff && (
          <form action={removeEmployeeAction} className="mt-2" onSubmit={(e) => { if (!window.confirm(`Take ${staff.name} off the staff list? Past payrolls stay.`)) e.preventDefault(); }}>
            <input type="hidden" name="id" value={staff.id} />
            <Button type="submit" variant="ghost" block>They no longer work here</Button>
          </form>
        )}
      </Modal>
    </>
  );
}

export function PrepareButton({ label }: { label: string }) {
  const [state, action, pending] = useActionState(preparePayrollAction, initial);
  return (
    <form action={action} className="space-y-3">
      <Button type="submit" loading={pending}>{label}</Button>
      {state.error && <FormMessage>{state.error}</FormMessage>}
    </form>
  );
}

export function AdjustDialog({ item, currency }: { item: PayItem; currency: string }) {
  const [open, setOpen] = useState(false);
  const [bonus, setBonus] = useState(String(item.bonus || ""));
  const [deduction, setDeduction] = useState(String(item.deduction || ""));
  const n = (v: string) => Number(v.replace(/,/g, "")) || 0;
  const [state, action, pending] = useActionState(async (prev: PayrollState, form: FormData) => {
    const result = await adjustPayAction(prev, form);
    if (!result.error) setOpen(false);
    return result;
  }, initial);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Change ${item.name}'s pay`} className="h-11 rounded-lg px-2 font-sans text-sm font-semibold text-[#0b5a3e] underline underline-offset-4">Change</button>
      <Modal open={open} onClose={() => setOpen(false)} size="sm" title={`${item.name}'s pay`} description={`Base pay ${formatMoney(item.base, { currency })}`}>
        <form action={action} className="space-y-4">
          <input type="hidden" name="item_id" value={item.id} />
          <Field label="Bonus" htmlFor="a-bonus"><Input id="a-bonus" name="bonus" inputMode="decimal" value={bonus} onChange={(e) => setBonus(e.target.value)} /></Field>
          <Field label="Deductions" htmlFor="a-ded" hint="Advance, absence, PAYE, pension"><Input id="a-ded" name="deduction" inputMode="decimal" value={deduction} onChange={(e) => setDeduction(e.target.value)} /></Field>
          <Field label="Reason" htmlFor="a-note" hint="Optional"><Input id="a-note" name="note" maxLength={200} defaultValue={item.note ?? ""} /></Field>
          <p className="leader text-sm">Take-home<i /><strong className="tnum">{formatMoney(item.base + n(bonus) - n(deduction), { currency })}</strong></p>
          {state.error && <FormMessage>{state.error}</FormMessage>}
          <Button type="submit" block loading={pending}>Save</Button>
        </form>
      </Modal>
    </>
  );
}

export function PayDialog({ runId, total, today, methods }: { runId: string; total: string; today: string; methods: string[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(payPayrollAction, initial);
  return (
    <>
      <Button onClick={() => setOpen(true)}>I&apos;ve paid everyone</Button>
      <Modal open={open} onClose={() => setOpen(false)} size="sm" title={`Mark ${total} as paid`} description="Do this after you have sent the money. It adds the total to your expenses, so your profit is right.">
        <form action={action} className="space-y-4">
          <input type="hidden" name="run_id" value={runId} />
          <Field label="Paid by" htmlFor="p-method"><Select id="p-method" name="method">{methods.map((m) => <option key={m}>{m}</option>)}</Select></Field>
          <Field label="Date paid" htmlFor="p-date"><Input id="p-date" name="paid_at" type="date" max={today} defaultValue={today} /></Field>
          {state.error && <FormMessage>{state.error}</FormMessage>}
          <Button type="submit" block loading={pending}>Mark as paid</Button>
        </form>
      </Modal>
    </>
  );
}
