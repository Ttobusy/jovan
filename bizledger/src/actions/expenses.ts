"use server";

import { revalidatePath } from "next/cache";
import { requireBusiness } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  friendlyError,
  isUuid,
  readDate,
  readMoney,
  readText,
  roleError,
} from "@/lib/action-utils";

/**
 * Operating expenses only. Buying stock is a purchase (see actions/inventory.ts)
 * and is never written here. Expenses are voided, never deleted.
 */

export interface ExpenseState {
  error?: string;
  message?: string;
}

const RECURRENCES = ["none", "daily", "weekly", "monthly", "yearly"] as const;

export async function createExpenseAction(
  _prev: ExpenseState,
  formData: FormData,
): Promise<ExpenseState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "expenses.create");
  if (denied) return { error: denied };

  const amount = readMoney(formData, "amount");
  if (amount === null || amount <= 0) return { error: "Enter an amount greater than zero." };

  const supabase = await createClient();

  let categoryId: string | null = null;
  const rawCategory = readText(formData, "category_id", 40);
  if (rawCategory) {
    if (!isUuid(rawCategory)) return { error: "Choose a valid category." };
    const { data: category } = await supabase
      .from("categories")
      .select("id")
      .eq("id", rawCategory)
      .eq("business_id", context.business.id)
      .maybeSingle();
    if (!category) return { error: "That category could not be found. Reload and try again." };
    categoryId = category.id;
  }

  const description = readText(formData, "description", 300);
  if (!categoryId && !description) {
    return { error: "Choose a category or describe the expense." };
  }

  const rawSpent = String(formData.get("spent_at") ?? "").trim();
  const spentAt = rawSpent ? readDate(formData, "spent_at") : new Date().toISOString();
  if (!spentAt) return { error: "Enter a valid date for the expense." };

  const rawRecurrence = String(formData.get("recurrence") ?? "none");
  const recurrence = (RECURRENCES as readonly string[]).includes(rawRecurrence)
    ? rawRecurrence
    : "none";

  const receiptUrl = readText(formData, "receipt_url", 500);
  if (receiptUrl && !/^https?:\/\/\S+$/i.test(receiptUrl)) {
    return { error: "That receipt photo link is not valid. Try uploading it again." };
  }

  const { error } = await supabase.rpc("record_expense", {
    p_business_id: context.business.id,
    p_amount: amount,
    p_category_id: categoryId,
    p_description: description,
    p_spent_at: spentAt,
    p_recurrence: recurrence,
    p_receipt_url: receiptUrl,
    p_paid_by: readText(formData, "paid_by", 80),
  });

  if (error) return { error: friendlyError(error.message) };

  revalidatePath("/expenses");
  revalidatePath("/dashboard");
  revalidatePath("/reports");

  return { message: "Expense recorded." };
}

export async function voidExpenseAction(
  _prev: ExpenseState,
  formData: FormData,
): Promise<ExpenseState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "expenses.void");
  if (denied) return { error: denied };

  const expenseId = readText(formData, "expense_id", 40);
  if (!isUuid(expenseId)) return { error: "That expense could not be found." };

  const reason = readText(formData, "reason", 300);
  if (!reason || reason.length < 3) return { error: "Give a short reason for voiding this expense." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("void_expense", {
    p_business_id: context.business.id,
    p_expense_id: expenseId,
    p_reason: reason,
  });

  if (error) return { error: friendlyError(error.message) };

  revalidatePath("/expenses");
  revalidatePath("/dashboard");
  revalidatePath("/reports");

  return { message: "Expense voided. It no longer counts in your reports." };
}
