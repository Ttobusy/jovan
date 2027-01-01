"use server";

import { revalidatePath } from "next/cache";
import { computeSaleTotals } from "@/lib/accounting";
import { requireBusiness } from "@/lib/auth";
import { can, type Capability } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import type { PaymentKind } from "@/lib/types";

/**
 * Every money-moving entry point for the Sales module.
 *
 * Rules followed here:
 *  - auth + role are re-checked on the server (never trusted from the UI)
 *  - `business_id` always comes from the session's business, never the form
 *  - the client may send product ids, quantities and (edited) prices; the
 *    `record_sale` RPC computes every total, the tax, the cost snapshot and
 *    the stock movement in one transaction
 *  - records are voided, never deleted
 */

export interface SaleActionState {
  error?: string;
  saleId?: string;
  invoiceNo?: string;
  total?: number;
  amountPaid?: number;
  paymentStatus?: string;
  /** Set when a payment was recorded against an existing sale. */
  paid?: boolean;
  /** Set when a sale was voided. */
  voided?: boolean;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const METHOD_KINDS: PaymentKind[] = ["cash", "transfer", "pos", "card", "credit", "other"];
const MAX_ITEMS = 200;
const MAX_PRICE = 1_000_000_000;
const MAX_QTY = 1_000_000;

interface SaleItemInput {
  product_id: string | null;
  name: string;
  sku: string | null;
  qty: number;
  unit_price: number;
  unit_discount: number;
}

/** Role check that returns a friendly error instead of throwing. */
function checkRole(role: string, capability: Capability): string | null {
  if (can(role as Parameters<typeof can>[0], capability)) return null;
  return "You do not have permission to do that. Ask the owner to upgrade your role.";
}

function toNumber(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(String(value ?? "").trim());
  return Number.isFinite(n) ? n : fallback;
}

function parseNumber(value: unknown): number | null {
  const raw = String(value ?? "").trim();
  if (raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** Postgres raises plain messages ("not enough stock for X (have 2, need 5)"). */
function friendly(message: string | null | undefined): string {
  const clean = (message ?? "").replace(/^Error:\s*/i, "").replace(/^PostgrestException:\s*/i, "").trim();
  if (!clean) return "Something went wrong. Please try again.";
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/** Validate and normalise the line items posted from the quick-entry form. */
function parseItems(raw: unknown, allowDiscount: boolean): SaleItemInput[] | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(raw ?? ""));
  } catch {
    return { error: "The sale lines could not be read. Reload the page and try again." };
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    return { error: "Add at least one item before saving." };
  }
  if (parsed.length > MAX_ITEMS) {
    return { error: `A sale can have at most ${MAX_ITEMS} lines.` };
  }

  const items: SaleItemInput[] = [];
  for (const entry of parsed) {
    const row = (entry ?? {}) as Record<string, unknown>;

    const productId =
      row.product_id === null || row.product_id === undefined || String(row.product_id) === ""
        ? null
        : String(row.product_id);
    if (productId !== null && !UUID_RE.test(productId)) {
      return { error: "One of the items is not a valid product." };
    }

    const name = String(row.name ?? "").trim().slice(0, 160);
    if (!name) return { error: "Every item needs a name." };

    const qty = toNumber(row.qty, Number.NaN);
    if (!Number.isFinite(qty) || qty <= 0 || qty > MAX_QTY) {
      return { error: `“${name}” needs a quantity greater than zero.` };
    }

    const unitPrice = toNumber(row.unit_price, Number.NaN);
    if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > MAX_PRICE) {
      return { error: `“${name}” has an invalid price.` };
    }

    const unitDiscount = toNumber(row.unit_discount, 0);
    if (!Number.isFinite(unitDiscount) || unitDiscount < 0 || unitDiscount > MAX_PRICE) {
      return { error: `“${name}” has an invalid discount.` };
    }
    if (unitDiscount > 0 && !allowDiscount) {
      return { error: "Only managers and owners can give discounts." };
    }

    items.push({
      product_id: productId,
      name,
      sku: typeof row.sku === "string" ? row.sku.slice(0, 80) : null,
      qty,
      unit_price: unitPrice,
      unit_discount: unitDiscount,
    });
  }

  return items;
}

/**
 * Record a sale. The client sends lines (product id + qty + edited price) and
 * a payment; `record_sale` computes subtotal, discounts, tax, totals, cost
 * snapshot, stock movements and any receivable.
 */
export async function recordSaleAction(
  _prev: SaleActionState,
  formData: FormData,
): Promise<SaleActionState> {
  const context = await requireBusiness();
  const roleError = checkRole(context.role, "sales.create");
  if (roleError) return { error: roleError };

  const allowDiscount = can(context.role, "sales.discount");
  const items = parseItems(formData.get("items"), allowDiscount);
  if ("error" in items) return items;

  // Never trust the business id or a product id from the client: the business
  // comes from the session, and every product must belong to it.
  const productIds = [...new Set(items.filter((i) => i.product_id).map((i) => i.product_id as string))];
  const supabase = await createClient();

  if (productIds.length > 0) {
    const { data: owned, error } = await supabase
      .from("products")
      .select("id, name, sku")
      .in("id", productIds)
      .eq("business_id", context.business.id);

    if (error) return { error: friendly(error.message) };
    const byId = new Map((owned ?? []).map((p) => [p.id as string, p]));
    for (const item of items) {
      if (!item.product_id) continue;
      const product = byId.get(item.product_id);
      if (!product) {
        return { error: `“${item.name}” is not in your product list. Reload the page and try again.` };
      }
      // Name and SKU are snapshotted from the database, never from the form.
      item.name = String(product.name);
      item.sku = product.sku === null ? null : String(product.sku);
    }
  }

  // Optional customer: an existing one is verified, a new one is created.
  let customerId: string | null = null;
  let customerName = String(formData.get("customer_name") ?? "").trim().slice(0, 160) || null;
  const customerPhone = String(formData.get("customer_phone") ?? "").trim().slice(0, 40) || null;
  const rawCustomerId = String(formData.get("customer_id") ?? "").trim();

  if (rawCustomerId) {
    if (!UUID_RE.test(rawCustomerId)) return { error: "Choose a valid customer." };
    const { data: customer, error } = await supabase
      .from("customers")
      .select("id, name")
      .eq("id", rawCustomerId)
      .eq("business_id", context.business.id)
      .maybeSingle();
    if (error) return { error: friendly(error.message) };
    if (!customer) return { error: "That customer could not be found. Pick another one." };
    customerId = customer.id;
    customerName = String(customer.name);
  } else if (customerName) {
    // Free-text customer: remember them for next time. If this fails the sale
    // still goes through - record_sale only needs the name.
    const { data: created } = await supabase
      .from("customers")
      .insert({ business_id: context.business.id, name: customerName, phone: customerPhone })
      .select("id")
      .maybeSingle();
    customerId = created?.id ?? null;
  }

  const orderDiscount = Math.max(0, toNumber(formData.get("order_discount")));
  const taxRate = Number(context.business.tax_rate) || 0;

  // Preview the totals with the same maths the RPC uses so a bad discount or
  // an over-payment gets a friendly message instead of a Postgres error.
  let preview: ReturnType<typeof computeSaleTotals>;
  try {
    preview = computeSaleTotals({
      lines: items.map((i) => ({ qty: i.qty, unitPrice: i.unit_price, unitDiscount: i.unit_discount })),
      orderDiscount,
      taxRate,
    });
  } catch (error) {
    return { error: friendly((error as Error).message) };
  }

  const credit = String(formData.get("credit") ?? "") === "on" || String(formData.get("credit") ?? "") === "true";
  let amountPaid = credit ? 0 : Math.max(0, toNumber(formData.get("amount_paid")));
  if (amountPaid > preview.total) amountPaid = preview.total;

  const rawKind = String(formData.get("method_kind") ?? "cash").trim();
  const methodKind: PaymentKind = METHOD_KINDS.includes(rawKind as PaymentKind)
    ? (rawKind as PaymentKind)
    : "cash";
  const methodName = String(formData.get("method_name") ?? "").trim().slice(0, 40) || "Cash";

  const payments =
    amountPaid > 0
      ? [{ amount: amountPaid, method_name: methodName, method_kind: methodKind }]
      : [];

  const notes = String(formData.get("notes") ?? "").trim().slice(0, 500) || null;

  // Double-submit guard (no-migration idempotency): if this user recorded an
  // identical sale moments ago, return the existing receipt instead of creating
  // a duplicate. This catches double taps / slow-network retries.
  const since = new Date(Date.now() - 90_000).toISOString();
  let recentQuery = supabase
    .from("sales")
    .select("id, invoice_no, total, amount_paid, payment_status")
    .eq("business_id", context.business.id)
    .eq("sold_by", context.user.id)
    .eq("status", "completed")
    .eq("total", preview.total)
    .eq("amount_paid", amountPaid)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(1);
  recentQuery = customerName
    ? recentQuery.eq("customer_name", customerName)
    : recentQuery.is("customer_name", null);
  const { data: recentDuplicate } = await recentQuery.maybeSingle();
  if (recentDuplicate) {
    return {
      saleId: String(recentDuplicate.id),
      invoiceNo: String(recentDuplicate.invoice_no ?? ""),
      total: Number(recentDuplicate.total ?? 0),
      amountPaid: Number(recentDuplicate.amount_paid ?? 0),
      paymentStatus: String(recentDuplicate.payment_status ?? "unpaid"),
    };
  }

  const { data, error } = await supabase.rpc("record_sale", {
    p_business_id: context.business.id,
    p_items: items,
    p_customer_id: customerId,
    p_customer_name: customerName,
    p_order_discount: orderDiscount,
    p_sold_at: new Date().toISOString(),
    p_notes: notes,
    p_payments: payments,
  });

  if (error) return { error: friendly(error.message) };

  const result = data as {
    sale_id?: string;
    invoice_no?: string;
    total?: number;
    amount_paid?: number;
    payment_status?: string;
  };
  if (!result?.sale_id) return { error: "The sale could not be saved. Try again." };

  revalidatePath("/sales");
  revalidatePath("/dashboard");

  return {
    saleId: String(result.sale_id),
    invoiceNo: String(result.invoice_no ?? ""),
    total: Number(result.total ?? 0),
    amountPaid: Number(result.amount_paid ?? 0),
    paymentStatus: String(result.payment_status ?? "unpaid"),
  };
}

/** Take a part payment (or settle the balance) on an existing sale. */
export async function recordPaymentAction(
  _prev: SaleActionState,
  formData: FormData,
): Promise<SaleActionState> {
  const context = await requireBusiness();
  const roleError = checkRole(context.role, "sales.create");
  if (roleError) return { error: roleError };

  const saleId = String(formData.get("sale_id") ?? "").trim();
  if (!UUID_RE.test(saleId)) return { error: "That sale could not be found." };

  const amount = parseNumber(formData.get("amount"));
  if (amount === null || amount <= 0) return { error: "Enter an amount greater than zero." };
  if (amount > 1_000_000_000) return { error: "That amount looks too big." };

  const rawKind = String(formData.get("method_kind") ?? "cash").trim();
  const methodKind: PaymentKind = METHOD_KINDS.includes(rawKind as PaymentKind)
    ? (rawKind as PaymentKind)
    : "cash";
  const methodName = String(formData.get("method_name") ?? "").trim().slice(0, 40) || "Cash";
  const note = String(formData.get("note") ?? "").trim().slice(0, 300) || null;

  const supabase = await createClient();

  // Re-read the sale server side: its balance is the source of truth.
  const { data: sale, error: saleError } = await supabase
    .from("sales")
    .select("id, total, amount_paid, status")
    .eq("id", saleId)
    .eq("business_id", context.business.id)
    .maybeSingle();

  if (saleError) return { error: friendly(saleError.message) };
  if (!sale) return { error: "That sale could not be found." };
  if (sale.status !== "completed") return { error: "This sale was voided, so no more payments apply." };

  const balance = Math.max(0, Number(sale.total) - Number(sale.amount_paid));
  if (amount > balance + 0.001) {
    return { error: `That is more than the balance of ${balance.toFixed(2)} due on this sale.` };
  }

  // Double-submit guard for balance payments.
  const since = new Date(Date.now() - 60_000).toISOString();
  const { data: recentPay } = await supabase
    .from("payments")
    .select("id")
    .eq("sale_id", saleId)
    .eq("business_id", context.business.id)
    .eq("amount", amount)
    .eq("method_name", methodName)
    .is("voided_at", null)
    .gte("paid_at", since)
    .limit(1)
    .maybeSingle();
  if (recentPay) {
    // The payment was already recorded; return current sale state.
    return {
      saleId,
      paid: true,
      amountPaid: Number(sale.amount_paid),
      total: Number(sale.total),
      paymentStatus: Number(sale.amount_paid) >= Number(sale.total) - 0.005 ? "paid" : "part_paid",
    };
  }

  const { data, error } = await supabase.rpc("record_sale_payment", {
    p_business_id: context.business.id,
    p_sale_id: saleId,
    p_amount: amount,
    p_method_name: methodName,
    p_method_kind: methodKind,
    p_paid_at: new Date().toISOString(),
    p_note: note,
  });

  if (error) return { error: friendly(error.message) };

  const result = data as { amount_paid?: number; total?: number; payment_status?: string };

  revalidatePath("/sales");
  revalidatePath("/dashboard");
  revalidatePath(`/sales/${saleId}`);

  return {
    saleId,
    paid: true,
    amountPaid: Number(result?.amount_paid ?? 0),
    total: Number(result?.total ?? 0),
    paymentStatus: String(result?.payment_status ?? "paid"),
  };
}

/** Void a sale: stock comes back, profit drops, nothing is ever deleted. */
export async function voidSaleAction(
  _prev: SaleActionState,
  formData: FormData,
): Promise<SaleActionState> {
  const context = await requireBusiness();
  const roleError = checkRole(context.role, "sales.void");
  if (roleError) return { error: roleError };

  const saleId = String(formData.get("sale_id") ?? "").trim();
  if (!UUID_RE.test(saleId)) return { error: "That sale could not be found." };

  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);
  if (reason.length < 3) return { error: "Give a short reason for voiding this sale." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("void_sale", {
    p_business_id: context.business.id,
    p_sale_id: saleId,
    p_reason: reason,
  });

  if (error) return { error: friendly(error.message) };

  revalidatePath("/sales");
  revalidatePath("/dashboard");
  revalidatePath(`/sales/${saleId}`);

  return { saleId, voided: true };
}
