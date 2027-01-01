"use server";

import { revalidatePath } from "next/cache";
import { friendlyError, isUuid, readDate, readMoney, readText, roleError } from "@/lib/action-utils";
import { requireBusiness } from "@/lib/auth";
import { currentPeriod } from "@/lib/bot/range";
import { createClient } from "@/lib/supabase/server";

export interface PayrollState {
  error?: string;
  message?: string;
}

async function owner() {
  const context = await requireBusiness();
  return { business: context.business.id, denied: roleError(context.role, "payroll.manage"), db: await createClient() };
}
const refresh = () => revalidatePath("/", "layout");

export async function saveEmployeeAction(_prev: PayrollState, form: FormData): Promise<PayrollState> {
  const { business, denied, db } = await owner();
  if (denied) return { error: denied };
  const name = readText(form, "name", 120);
  const salary = readMoney(form, "salary");
  if (!name) return { error: "Enter their name." };
  if (salary === null || salary <= 0) return { error: "Enter their monthly pay." };
  const row = { name, salary, job_title: readText(form, "job_title", 80), phone: readText(form, "phone", 40) };
  const id = readText(form, "id", 40);
  const { error } = id
    ? await db.from("employees").update(row).eq("id", id).eq("business_id", business)
    : await db.from("employees").insert({ ...row, business_id: business });
  if (error) return { error: friendlyError(error.message) };
  refresh();
  return { message: id ? "Saved." : `${name} added.` };
}

export async function removeEmployeeAction(form: FormData): Promise<void> {
  const { business, denied, db } = await owner();
  const id = readText(form, "id", 40);
  if (denied || !isUuid(id)) return;
  await db.from("employees").update({ is_active: false }).eq("id", id).eq("business_id", business);
  refresh();
}

export async function preparePayrollAction(_prev: PayrollState, _form: FormData): Promise<PayrollState> {
  const { business, denied, db } = await owner();
  if (denied) return { error: denied };
  const { error } = await db.rpc("prepare_payroll", { p_business_id: business, p_period: currentPeriod() });
  if (error) return { error: friendlyError(error.message) };
  refresh();
  return { message: "Payroll prepared." };
}

export async function adjustPayAction(_prev: PayrollState, form: FormData): Promise<PayrollState> {
  const { business, denied, db } = await owner();
  if (denied) return { error: denied };
  const id = readText(form, "item_id", 40);
  if (!isUuid(id)) return { error: "That person could not be found." };
  const { error } = await db.rpc("update_payroll_item", {
    p_business_id: business,
    p_item_id: id,
    p_bonus: readMoney(form, "bonus") ?? 0,
    p_deduction: readMoney(form, "deduction") ?? 0,
    p_note: readText(form, "note", 200),
  });
  if (error) return { error: friendlyError(error.message) };
  refresh();
  return { message: "Pay updated." };
}

export async function payPayrollAction(_prev: PayrollState, form: FormData): Promise<PayrollState> {
  const { business, denied, db } = await owner();
  if (denied) return { error: denied };
  const id = readText(form, "run_id", 40);
  if (!isUuid(id)) return { error: "That payroll could not be found." };
  const { error } = await db.rpc("mark_payroll_paid", {
    p_business_id: business,
    p_run_id: id,
    p_method_name: readText(form, "method", 40) ?? "Transfer",
    p_paid_at: readDate(form, "paid_at") ?? new Date().toISOString(),
  });
  if (error) return { error: friendlyError(error.message) };
  refresh();
  return { message: "Payroll marked as paid and added to your expenses." };
}
