"use server";

import { revalidatePath } from "next/cache";
import { currencySymbol } from "@/lib/format";
import { requireBusiness } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { allRows } from "@/lib/supabase/all-rows";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_DASHBOARD_CARDS, type PaymentKind } from "@/lib/types";
import {
  friendlyError,
  isUuid,
  readBool,
  readNumber,
  readText,
  roleError,
} from "@/lib/action-utils";

/**
 * Settings: business profile, modules, dashboard cards, your account,
 * categories/units/payment methods and team membership.
 * Every action re-checks the caller's role; RLS is the second line of defence.
 */

export interface SettingsState {
  error?: string;
  message?: string;
}

const CURRENCIES = ["NGN", "GHS", "KES", "ZAR", "USD", "GBP", "EUR"] as const;
const MODULE_KEYS = ["sales", "expenses", "inventory", "debts", "reports"] as const;
const CATEGORY_KINDS = ["expense", "sale", "product"] as const;
const PAYMENT_KINDS: PaymentKind[] = ["cash", "transfer", "pos", "card", "credit", "other"];

function catalogError(message: string | null | undefined, what: string): string {
  if (/duplicate key/i.test(message ?? "")) return `A ${what} with that name already exists.`;
  return friendlyError(message);
}

// ---------------------------------------------------------------------------
// Business profile & branding
// ---------------------------------------------------------------------------
export async function updateBusinessAction(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "settings.edit");
  if (denied) return { error: denied };

  const name = readText(formData, "name", 120);
  if (!name || name.length < 2) return { error: "Business name must be at least 2 characters." };

  const currency = String(formData.get("currency") ?? "").trim().toUpperCase();
  if (!(CURRENCIES as readonly string[]).includes(currency)) {
    return { error: "Choose one of the supported currencies." };
  }

  const rawSymbol = String(formData.get("currency_symbol") ?? "").trim().slice(0, 4);
  const symbol = rawSymbol || currencySymbol(currency);

  const taxRate = readNumber(formData, "tax_rate") ?? 0;
  if (taxRate < 0 || taxRate > 100) return { error: "Tax rate must be between 0 and 100." };

  const brandColor = String(formData.get("brand_color") ?? "").trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(brandColor)) {
    return { error: "Brand colour must look like #0B2545." };
  }

  const logoUrl = readText(formData, "logo_url", 500);
  if (logoUrl && !/^https?:\/\/\S+$/i.test(logoUrl)) {
    return { error: "Logo link must start with https:// (or leave it blank)." };
  }

  const receiptFooter = readText(formData, "receipt_footer", 300);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("businesses")
    .update({
      name,
      currency,
      currency_symbol: symbol,
      tax_rate: taxRate,
      brand_color: brandColor.toUpperCase(),
      logo_url: logoUrl,
      receipt_footer: receiptFooter,
    })
    .eq("id", context.business.id)
    .select("id")
    .maybeSingle();

  if (error) return { error: friendlyError(error.message) };
  if (!data) return { error: "Only the business owner can change these settings." };

  revalidatePath("/", "layout");
  return { message: "Business details saved." };
}

// ---------------------------------------------------------------------------
// Modules
// ---------------------------------------------------------------------------
export async function updateModulesAction(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "settings.modules");
  if (denied) return { error: denied };

  const modules: Record<string, boolean> = {
    ...(context.business.modules ?? {}),
    dashboard: true,
  };
  for (const key of MODULE_KEYS) {
    modules[key] = readBool(formData, `module_${key}`);
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("businesses")
    .update({ modules })
    .eq("id", context.business.id)
    .select("id")
    .maybeSingle();

  if (error) return { error: friendlyError(error.message) };
  if (!data) return { error: "Only the business owner can change modules." };

  revalidatePath("/", "layout");
  return { message: "Modules saved. Your menu updates straight away." };
}

// ---------------------------------------------------------------------------
// Dashboard cards
// ---------------------------------------------------------------------------
export async function updateDashboardCardsAction(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "settings.edit");
  if (denied) return { error: denied };

  const selected = formData.getAll("cards").map((value) => String(value));
  const seen = new Set<string>();
  const cards: string[] = [];
  for (const key of selected) {
    if ((DEFAULT_DASHBOARD_CARDS as readonly string[]).includes(key) && !seen.has(key)) {
      seen.add(key);
      cards.push(key);
    }
  }
  if (cards.length === 0) return { error: "Keep at least one card on the dashboard." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("businesses")
    .update({ dashboard_cards: cards })
    .eq("id", context.business.id)
    .select("id")
    .maybeSingle();

  if (error) return { error: friendlyError(error.message) };
  if (!data) return { error: "Only the business owner can choose dashboard cards." };

  revalidatePath("/dashboard");
  revalidatePath("/settings");
  return { message: "Dashboard cards saved." };
}

// ---------------------------------------------------------------------------
// Your account (any signed-in member)
// ---------------------------------------------------------------------------
export async function updateProfileAction(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const context = await requireBusiness();

  const fullName = readText(formData, "full_name", 120);
  if (!fullName) return { error: "Enter your name." };
  const phone = readText(formData, "phone", 40);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({ full_name: fullName, phone })
    .eq("id", context.user.id)
    .select("id")
    .maybeSingle();

  if (error) return { error: friendlyError(error.message) };
  if (!data) return { error: "Your profile could not be updated. Try again." };

  revalidatePath("/", "layout");
  return { message: "Your profile is updated." };
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------
export async function createCategoryAction(formData: FormData): Promise<SettingsState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "settings.edit");
  if (denied) return { error: denied };

  const name = readText(formData, "name", 80);
  if (!name) return { error: "Give the category a name." };
  const kindRaw = String(formData.get("kind") ?? "expense");
  if (!(CATEGORY_KINDS as readonly string[]).includes(kindRaw)) {
    return { error: "Choose what the category is for." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("categories").insert({
    business_id: context.business.id,
    name,
    kind: kindRaw,
    sort_order: 99,
  });
  if (error) return { error: catalogError(error.message, "category") };

  revalidatePath("/settings");
  revalidatePath("/expenses");
  revalidatePath("/inventory");
  return { message: `Category “${name}” added.` };
}

export async function renameCategoryAction(formData: FormData): Promise<SettingsState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "settings.edit");
  if (denied) return { error: denied };

  const id = readText(formData, "id", 40);
  if (!isUuid(id)) return { error: "That category could not be found." };
  const name = readText(formData, "name", 80);
  if (!name) return { error: "Give the category a name." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categories")
    .update({ name })
    .eq("id", id)
    .eq("business_id", context.business.id)
    .select("id")
    .maybeSingle();
  if (error) return { error: catalogError(error.message, "category") };
  if (!data) return { error: "That category could not be found." };

  revalidatePath("/settings");
  revalidatePath("/expenses");
  return { message: "Category renamed." };
}

export async function toggleCategoryAction(formData: FormData): Promise<SettingsState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "settings.edit");
  if (denied) return { error: denied };

  const id = readText(formData, "id", 40);
  if (!isUuid(id)) return { error: "That category could not be found." };
  const archived = String(formData.get("archived") ?? "") === "true";

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categories")
    .update({ archived })
    .eq("id", id)
    .eq("business_id", context.business.id)
    .select("id")
    .maybeSingle();
  if (error) return { error: friendlyError(error.message) };
  if (!data) return { error: "That category could not be found." };

  revalidatePath("/settings");
  revalidatePath("/expenses");
  return { message: archived ? "Category archived. Past records keep their label." : "Category restored." };
}

// ---------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------
export async function createUnitAction(formData: FormData): Promise<SettingsState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "settings.edit");
  if (denied) return { error: denied };

  const name = readText(formData, "name", 40);
  if (!name) return { error: "Give the unit a name (e.g. piece, kg, hour)." };

  const supabase = await createClient();
  const { error } = await supabase.from("units").insert({
    business_id: context.business.id,
    name,
    sort_order: 99,
  });
  if (error) return { error: catalogError(error.message, "unit") };

  revalidatePath("/settings");
  return { message: `Unit “${name}” added.` };
}

export async function renameUnitAction(formData: FormData): Promise<SettingsState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "settings.edit");
  if (denied) return { error: denied };

  const id = readText(formData, "id", 40);
  if (!isUuid(id)) return { error: "That unit could not be found." };
  const name = readText(formData, "name", 40);
  if (!name) return { error: "Give the unit a name." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("units")
    .update({ name })
    .eq("id", id)
    .eq("business_id", context.business.id)
    .select("id")
    .maybeSingle();
  if (error) return { error: catalogError(error.message, "unit") };
  if (!data) return { error: "That unit could not be found." };

  revalidatePath("/settings");
  return { message: "Unit renamed." };
}

// ---------------------------------------------------------------------------
// Payment methods
// ---------------------------------------------------------------------------
export async function createPaymentMethodAction(formData: FormData): Promise<SettingsState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "settings.edit");
  if (denied) return { error: denied };

  const name = readText(formData, "name", 40);
  if (!name) return { error: "Give the payment method a name." };
  const kindRaw = String(formData.get("kind") ?? "cash");
  if (!PAYMENT_KINDS.includes(kindRaw as PaymentKind)) {
    return { error: "Choose a valid payment type." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("payment_methods").insert({
    business_id: context.business.id,
    name,
    kind: kindRaw,
    enabled: true,
    sort_order: 99,
  });
  if (error) return { error: catalogError(error.message, "payment method") };

  revalidatePath("/settings");
  revalidatePath("/sales/new");
  return { message: `Payment method “${name}” added.` };
}

export async function renamePaymentMethodAction(formData: FormData): Promise<SettingsState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "settings.edit");
  if (denied) return { error: denied };

  const id = readText(formData, "id", 40);
  if (!isUuid(id)) return { error: "That payment method could not be found." };
  const name = readText(formData, "name", 40);
  if (!name) return { error: "Give the payment method a name." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payment_methods")
    .update({ name })
    .eq("id", id)
    .eq("business_id", context.business.id)
    .select("id")
    .maybeSingle();
  if (error) return { error: catalogError(error.message, "payment method") };
  if (!data) return { error: "That payment method could not be found." };

  revalidatePath("/settings");
  revalidatePath("/sales/new");
  return { message: "Payment method renamed." };
}

export async function togglePaymentMethodAction(formData: FormData): Promise<SettingsState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "settings.edit");
  if (denied) return { error: denied };

  const id = readText(formData, "id", 40);
  if (!isUuid(id)) return { error: "That payment method could not be found." };
  const enabledRaw = String(formData.get("enabled") ?? "") === "true";
  const kind = String(formData.get("kind") ?? "");
  if (enabledRaw && kind === "credit") {
    return { error: "Credit is not a till payment. Record a sale as “Pay later” instead." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payment_methods")
    .update({ enabled: enabledRaw })
    .eq("id", id)
    .eq("business_id", context.business.id)
    .select("id")
    .maybeSingle();
  if (error) return { error: friendlyError(error.message) };
  if (!data) return { error: "That payment method could not be found." };

  revalidatePath("/settings");
  revalidatePath("/sales/new");
  return { message: enabledRaw ? "Payment method enabled." : "Payment method turned off." };
}

// ---------------------------------------------------------------------------
// Team
// ---------------------------------------------------------------------------
export async function addMemberAction(formData: FormData): Promise<SettingsState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "team.manage");
  if (denied) return { error: denied };

  const email = readText(formData, "email", 200);
  if (!email || !email.includes("@")) return { error: "Enter the email they signed up with." };
  const role = String(formData.get("role") ?? "sales");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("add_member_by_email", {
    p_business_id: context.business.id,
    p_email: email,
    p_role: role,
  });
  if (error) return { error: friendlyError(error.message) };

  revalidatePath("/settings");
  return { message: `${data} added as ${role === "manager" ? "Manager" : "Sales staff"}. They see this business when they next sign in.` };
}

export async function updateMemberRoleAction(formData: FormData): Promise<SettingsState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "team.manage");
  if (denied) return { error: denied };

  const userId = readText(formData, "user_id", 40);
  if (!isUuid(userId)) return { error: "That team member could not be found." };
  if (userId === context.user.id) return { error: "You cannot change your own role." };
  if (userId === context.business.owner_id) return { error: "The business owner's role cannot be changed." };

  const roleRaw = String(formData.get("role") ?? "");
  if (roleRaw !== "manager" && roleRaw !== "sales") {
    return { error: "Choose Manager or Sales staff." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("business_members")
    .update({ role: roleRaw })
    .eq("business_id", context.business.id)
    .eq("user_id", userId)
    .select("user_id")
    .maybeSingle();

  if (error) return { error: friendlyError(error.message) };
  if (!data) return { error: "That team member could not be found." };

  revalidatePath("/settings");
  return { message: `Role updated to ${roleRaw === "manager" ? "Manager" : "Sales staff"}.` };
}

export async function removeMemberAction(formData: FormData): Promise<SettingsState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "team.manage");
  if (denied) return { error: denied };

  const userId = readText(formData, "user_id", 40);
  if (!isUuid(userId)) return { error: "That team member could not be found." };
  if (userId === context.user.id) return { error: "You cannot remove yourself." };
  if (userId === context.business.owner_id) return { error: "The business owner cannot be removed." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("business_members")
    .delete()
    .eq("business_id", context.business.id)
    .eq("user_id", userId)
    .select("user_id")
    .maybeSingle();

  if (error) return { error: friendlyError(error.message) };
  if (!data) return { error: "That team member could not be found." };

  revalidatePath("/settings");
  return { message: "Team member removed. Records they created stay in your business." };
}

/** Export the business's records as JSON (only what RLS lets this caller read). */
const EXPORT_TABLES = {
  categories: "id, name, kind, archived, sort_order",
  units: "id, name, sort_order",
  payment_methods: "id, name, kind, enabled, sort_order",
  products: "id, name, sku, type, category_id, unit_id, selling_price, track_stock, stock_qty, low_stock_threshold, is_active, created_at",
  customers: "id, name, phone, email, notes",
  sales: "id, invoice_no, customer_id, customer_name, sold_by, sold_at, subtotal, discount_total, tax_amount, total, amount_paid, payment_status, status, method_name, method_kind, is_credit, notes, voided_at, void_reason",
  sale_items: "id, sale_id, product_id, name, sku, qty, unit_price, unit_discount, line_total",
  payments: "id, direction, sale_id, debt_id, purchase_id, amount, paid_at, method_name, method_kind, payment_kind, note, voided_at",
  expenses: "id, category_id, category_name, amount, description, spent_at, recurrence, next_due_at, receipt_url, paid_by, status, void_reason, voided_at",
  debts: "id, direction, party_name, party_phone, source, source_id, original_amount, amount_paid, due_date, status, notes, voided_at",
  inventory_movements: "id, product_id, kind, qty_delta, note, created_at",
  employees: "id, name, job_title, phone, salary, is_active, created_at",
  payroll_runs: "id, period, status, total_paid, method_name, paid_at",
  payroll_items: "id, run_id, employee_id, name, base, bonus, deduction, note, net",
} as const;

/** Every record the person may see. */
export async function exportBusinessDataAction(): Promise<string> {
  const context = await requireBusiness();
  if (!can(context.role, "reports.export")) {
    throw new Error("You do not have permission to export business data.");
  }
  const id = context.business.id;
  const supabase = await createClient();

  const tables = await Promise.all(
    Object.entries(EXPORT_TABLES).map(async ([table, columns]) => {
      const { data, error } = await allRows(supabase.from(table).select(columns).eq("business_id", id).order("id"));
      // A partial file that looks complete is worse than none.
      if (error) throw new Error(`The export stopped at ${table}. Please try again.`);
      return [table, data] as const;
    }),
  );
  const [business, members, costs] = await Promise.all([
    supabase.from("businesses").select("*").eq("id", id).maybeSingle(),
    supabase.from("business_members").select("user_id, role, created_at").eq("business_id", id),
    can(context.role, "inventory.viewCost") ? supabase.rpc("product_costs", { p_business_id: id }) : { data: null },
  ]);

  return JSON.stringify(
    { exported_at: new Date().toISOString(), business: business.data, members: members.data ?? [], product_costs: costs.data ?? [], ...Object.fromEntries(tables) },
    null,
    2,
  );
}
