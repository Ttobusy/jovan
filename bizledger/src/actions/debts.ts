"use server";

import { revalidatePath } from "next/cache";
import { requireBusiness } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { PaymentKind } from "@/lib/types";
import {
  friendlyError,
  isUuid,
  readDate,
  readMoney,
  readText,
  roleError,
} from "@/lib/action-utils";

/**
 * Debts: money owed to the business (receivable) and money it owes (payable).
 *  - repayments are payments, never sales and never expenses (pay_debt RPC)
 *  - paying reduces the balance via the payments trigger in SQL
 */

export interface DebtState {
  error?: string;
  message?: string;
}

const METHOD_KINDS: PaymentKind[] = ["cash", "transfer", "pos", "card", "credit", "other"];

export async function createDebtAction(
  _prev: DebtState,
  formData: FormData,
): Promise<DebtState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "debts.create");
  if (denied) return { error: denied };

  const direction = String(formData.get("direction") ?? "receivable");
  if (direction !== "receivable" && direction !== "payable") {
    return { error: "Choose whether the money is owed to you or by you." };
  }

  const partyName = readText(formData, "party_name", 160);
  if (!partyName) {
    return {
      error:
        direction === "receivable"
          ? "Who owes you? Enter a name."
          : "Who do you owe? Enter a name.",
    };
  }

  const amount = readMoney(formData, "amount");
  if (amount === null || amount <= 0) return { error: "Enter an amount greater than zero." };

  const rawDue = String(formData.get("due_date") ?? "").trim();
  const dueDate = rawDue ? readDate(formData, "due_date", true) : null;
  if (rawDue && !dueDate) return { error: "Enter a valid due date, or leave it blank." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_debt", {
    p_business_id: context.business.id,
    p_direction: direction,
    p_party_name: partyName,
    p_amount: amount,
    p_due_date: dueDate,
    p_party_phone: readText(formData, "party_phone", 40),
    p_notes: readText(formData, "notes", 300),
  });

  if (error) return { error: friendlyError(error.message) };

  revalidatePath("/debts");
  revalidatePath("/dashboard");

  return {
    message:
      direction === "receivable"
        ? `Added: ${partyName} owes ${formatMoney(amount, { currency: context.business.currency })}.`
        : `Added: you owe ${partyName} ${formatMoney(amount, { currency: context.business.currency })}.`,
  };
}

export async function payDebtAction(
  _prev: DebtState,
  formData: FormData,
): Promise<DebtState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "debts.pay");
  if (denied) return { error: denied };

  const debtId = readText(formData, "debt_id", 40);
  if (!isUuid(debtId)) return { error: "That debt could not be found." };

  const amount = readMoney(formData, "amount");
  if (amount === null || amount <= 0) return { error: "Enter an amount greater than zero." };

  const supabase = await createClient();
  const { data: debt, error: readError } = await supabase
    .from("debts")
    .select("id, direction, party_name, original_amount, amount_paid, voided_at, source, source_id")
    .eq("id", debtId)
    .eq("business_id", context.business.id)
    .maybeSingle();

  if (readError) return { error: friendlyError(readError.message) };
  if (!debt || debt.voided_at) return { error: "That debt could not be found." };

  const balance = Math.max(0, Number(debt.original_amount) - Number(debt.amount_paid));
  if (balance <= 0) return { error: "This debt is already settled." };
  if (amount > balance + 0.001) {
    return {
      error: `That is more than the balance of ${formatMoney(balance, {
        currency: context.business.currency,
      })} still outstanding.`,
    };
  }

  const rawKind = String(formData.get("method_kind") ?? "cash").trim();
  const methodKind: PaymentKind = METHOD_KINDS.includes(rawKind as PaymentKind)
    ? (rawKind as PaymentKind)
    : "cash";
  const methodName = readText(formData, "method_name", 40) ?? "Cash";

  const { data, error } = await supabase.rpc("pay_debt", {
    p_business_id: context.business.id,
    p_debt_id: debtId,
    p_amount: amount,
    p_method_name: methodName,
    p_method_kind: methodKind,
    p_paid_at: new Date().toISOString(),
    p_note: readText(formData, "note", 300),
  });

  if (error) return { error: friendlyError(error.message) };

  const result = (data ?? {}) as { balance?: number; status?: string; amount_paid?: number };
  const remaining = Math.max(0, Number(result.balance ?? balance - amount));

  revalidatePath("/debts");
  revalidatePath("/dashboard");
  revalidatePath("/reports");
  if (debt.source === "sale" && debt.source_id) revalidatePath(`/sales/${debt.source_id}`);

  return {
    message:
      remaining <= 0.005
        ? `Payment recorded. ${debt.party_name} is settled in full.`
        : `Payment recorded. Balance remaining: ${formatMoney(remaining, {
            currency: context.business.currency,
          })}.`,
  };
}

/** Add or correct a phone number or due date so reminders are possible. */
export async function updateDebtDetailsAction(
  _prev: DebtState,
  formData: FormData,
): Promise<DebtState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "debts.create");
  if (denied) return { error: denied };

  const debtId = readText(formData, "debt_id", 40);
  if (!isUuid(debtId)) return { error: "That debt could not be found." };

  const update: Record<string, unknown> = {};
  const rawPhone = String(formData.get("party_phone") ?? "");
  if (rawPhone.trim()) {
    const phone = readText(formData, "party_phone", 40);
    if (phone) update.party_phone = phone;
  } else if (formData.has("party_phone")) {
    update.party_phone = null;
  }

  const rawDue = String(formData.get("due_date") ?? "").trim();
  if (rawDue) {
    const dueDate = readDate(formData, "due_date", true);
    if (!dueDate) return { error: "Enter a valid due date, or leave it blank." };
    update.due_date = dueDate;
  } else if (formData.has("due_date")) {
    update.due_date = null;
  }

  const updateNotes = formData.has("notes");
  if (updateNotes) update.notes = readText(formData, "notes", 300);

  if (Object.keys(update).length === 0) return { error: "Nothing to save." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("debts")
    .update(update)
    .eq("id", debtId)
    .eq("business_id", context.business.id)
    .select("id")
    .maybeSingle();

  if (error) return { error: friendlyError(error.message) };
  if (!data) return { error: "That debt could not be found. Reload and try again." };

  revalidatePath("/debts");
  return { message: "Saved. Reminders and due dates are up to date." };
}
