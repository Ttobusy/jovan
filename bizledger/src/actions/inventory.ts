"use server";

import { revalidatePath } from "next/cache";
import { round2 } from "@/lib/accounting/money";
import { formatQty } from "@/lib/format";
import { requireBusiness } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  friendlyError,
  isUuid,
  readBool,
  readDate,
  readMoney,
  readNumber,
  readText,
  roleError,
} from "@/lib/action-utils";

/**
 * Inventory: products, restocking and stock adjustments.
 *  - every action re-checks the caller's role for the session's business
 *  - cost prices never come from the browser: restock/adjust go through the
 *    SQL RPCs, which apply weighted-average cost and audit every movement
 *  - products are archived (is_active = false), never deleted
 */

export interface InventoryState {
  error?: string;
  message?: string;
  productId?: string;
  saved?: boolean;
}

async function categoryExists(businessId: string, id: string): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("categories")
    .select("id")
    .eq("id", id)
    .eq("business_id", businessId)
    .maybeSingle();
  return Boolean(data);
}

async function unitExists(businessId: string, id: string): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("units")
    .select("id")
    .eq("id", id)
    .eq("business_id", businessId)
    .maybeSingle();
  return Boolean(data);
}

/** Shared parsing for the create/edit product form. */
async function parseProductForm(businessId: string, formData: FormData) {
  const name = readText(formData, "name", 160);
  if (!name || name.length < 2) return { error: "Give the product a name (2 characters or more)." } as const;

  const type = formData.get("type") === "service" ? "service" : "product";
  const sku = readText(formData, "sku", 60);

  let categoryId: string | null = null;
  const rawCategory = readText(formData, "category_id", 40);
  if (rawCategory) {
    if (!isUuid(rawCategory) || !(await categoryExists(businessId, rawCategory))) {
      return { error: "That category could not be found. Reload and try again." } as const;
    }
    categoryId = rawCategory;
  }

  let unitId: string | null = null;
  const rawUnit = readText(formData, "unit_id", 40);
  if (rawUnit) {
    if (!isUuid(rawUnit) || !(await unitExists(businessId, rawUnit))) {
      return { error: "That unit could not be found. Reload and try again." } as const;
    }
    unitId = rawUnit;
  }

  const sellingPrice = readMoney(formData, "selling_price");
  if (sellingPrice === null) return { error: "Enter a selling price (0 or more)." } as const;

  const trackStock = type === "product" && readBool(formData, "track_stock");

  let lowThreshold = 0;
  if (trackStock) {
    const raw = String(formData.get("low_stock_threshold") ?? "").trim();
    const parsed = raw === "" ? 0 : readNumber(formData, "low_stock_threshold");
    if (parsed === null || parsed < 0 || parsed > 1_000_000_000) {
      return { error: "Low stock alert must be zero or more." } as const;
    }
    lowThreshold = parsed;
  }

  return {
    name,
    type,
    sku,
    categoryId,
    unitId,
    sellingPrice,
    trackStock,
    lowThreshold,
  } as const;
}

/** Read an optional cost price. Returns undefined when blank, null when invalid. */
function readOptionalCost(formData: FormData): number | undefined | null {
  const raw = String(formData.get("cost_price") ?? "").trim();
  if (raw === "") return undefined;
  return readMoney(formData, "cost_price");
}

export async function createProductAction(
  _prev: InventoryState,
  formData: FormData,
): Promise<InventoryState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "inventory.edit");
  if (denied) return { error: denied };

  const parsed = await parseProductForm(context.business.id, formData);
  if ("error" in parsed) return { error: parsed.error };

  const costPrice = readOptionalCost(formData);
  if (costPrice === null) return { error: "Enter a cost price (0 or more)." };

  const rawQty = String(formData.get("stock_qty") ?? "").trim();
  let openingQty = 0;
  if (parsed.trackStock && rawQty !== "") {
    const qty = readNumber(formData, "stock_qty");
    if (qty === null || qty < 0 || qty > 1_000_000_000) {
      return { error: "Opening stock must be zero or more." };
    }
    openingQty = Math.round(qty * 1000) / 1000;
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .insert({
      business_id: context.business.id,
      name: parsed.name,
      sku: parsed.sku,
      type: parsed.type,
      category_id: parsed.categoryId,
      unit_id: parsed.unitId,
      cost_price: costPrice ?? 0,
      selling_price: parsed.sellingPrice,
      track_stock: parsed.trackStock,
      stock_qty: openingQty,
      low_stock_threshold: parsed.lowThreshold,
      opening_stock_cost: parsed.trackStock ? round2(openingQty * (costPrice ?? 0)) : null,
      created_by: context.user.id,
    })
    .select("id")
    .single();

  if (error || !data) return { error: friendlyError(error?.message) };

  if (parsed.trackStock && openingQty > 0) {
    const { error: moveError } = await supabase.from("inventory_movements").insert({
      business_id: context.business.id,
      product_id: data.id,
      kind: "opening",
      qty_delta: openingQty,
      unit_cost: costPrice ?? 0,
      note: "Opening stock",
      created_by: context.user.id,
    });
    if (moveError) console.error("opening stock movement", moveError.message);
  }

  revalidatePath("/inventory");
  revalidatePath("/sales/new");
  revalidatePath("/dashboard");

  return {
    productId: String(data.id),
    saved: true,
    message: `“${parsed.name}” added to your catalogue.`,
  };
}

export async function updateProductAction(
  _prev: InventoryState,
  formData: FormData,
): Promise<InventoryState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "inventory.edit");
  if (denied) return { error: denied };

  const productId = readText(formData, "product_id", 40);
  if (!isUuid(productId)) return { error: "That product could not be found." };

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("products")
    .select("id, name")
    .eq("id", productId)
    .eq("business_id", context.business.id)
    .maybeSingle();
  if (!existing) return { error: "That product could not be found. Reload and try again." };

  const parsed = await parseProductForm(context.business.id, formData);
  if ("error" in parsed) return { error: parsed.error };

  const costPrice = readOptionalCost(formData);
  if (costPrice === null) return { error: "Enter a cost price (0 or more), or leave it blank to keep the current one." };

  const update: Record<string, unknown> = {
    name: parsed.name,
    sku: parsed.sku,
    type: parsed.type,
    category_id: parsed.categoryId,
    unit_id: parsed.unitId,
    selling_price: parsed.sellingPrice,
    track_stock: parsed.trackStock,
    low_stock_threshold: parsed.lowThreshold,
  };
  if (costPrice !== undefined) update.cost_price = costPrice;

  const { data, error } = await supabase
    .from("products")
    .update(update)
    .eq("id", productId)
    .eq("business_id", context.business.id)
    .select("id")
    .maybeSingle();

  if (error) return { error: friendlyError(error.message) };
  if (!data) return { error: "That product could not be found. Reload and try again." };

  revalidatePath("/inventory");
  revalidatePath(`/inventory/${productId}`);
  revalidatePath("/sales/new");

  return { productId, saved: true, message: "Product saved." };
}

/** Archive or restore a product. It is never deleted, so past sales keep their history. */
export async function setProductActiveAction(
  _prev: InventoryState,
  formData: FormData,
): Promise<InventoryState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "inventory.edit");
  if (denied) return { error: denied };

  const productId = readText(formData, "product_id", 40);
  if (!isUuid(productId)) return { error: "That product could not be found." };
  const active = String(formData.get("active") ?? "") === "true";

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .update({ is_active: active })
    .eq("id", productId)
    .eq("business_id", context.business.id)
    .select("id, name")
    .maybeSingle();

  if (error) return { error: friendlyError(error.message) };
  if (!data) return { error: "That product could not be found. Reload and try again." };

  revalidatePath("/inventory");
  revalidatePath(`/inventory/${productId}`);
  revalidatePath("/sales/new");

  return {
    productId,
    saved: true,
    message: active
      ? `“${data.name}” is back in your catalogue.`
      : `“${data.name}” archived. It stays in your history and past receipts.`,
  };
}

/** Buying stock: adds quantity, updates average cost, optionally records a supplier debt. */
export async function restockAction(
  _prev: InventoryState,
  formData: FormData,
): Promise<InventoryState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "inventory.edit");
  if (denied) return { error: denied };

  const productId = readText(formData, "product_id", 40);
  if (!isUuid(productId)) return { error: "That product could not be found." };

  const qty = readNumber(formData, "qty");
  if (qty === null || qty <= 0 || qty > 1_000_000_000) {
    return { error: "Enter how many you are adding (more than zero)." };
  }

  const rawCost = String(formData.get("unit_cost") ?? "").trim();
  let unitCost: number | null = null;
  if (rawCost !== "") {
    unitCost = readMoney(formData, "unit_cost");
    if (unitCost === null) return { error: "Enter a valid unit cost, or leave it blank to use the current cost." };
  }

  const rawPaid = String(formData.get("paid_amount") ?? "").trim();
  let paidAmount = 0;
  if (rawPaid !== "") {
    const paid = readMoney(formData, "paid_amount");
    if (paid === null) return { error: "Enter how much you paid now (0 or more)." };
    paidAmount = paid;
  }

  const rawDue = String(formData.get("due_date") ?? "").trim();
  const dueDate = rawDue ? readDate(formData, "due_date", true) : null;
  if (rawDue && !dueDate) return { error: "Enter a valid due date, or leave it blank." };

  const supabase = await createClient();
  const { data: product } = await supabase
    .from("products")
    .select("id, name")
    .eq("id", productId)
    .eq("business_id", context.business.id)
    .maybeSingle();
  if (!product) return { error: "That product could not be found. Reload and try again." };

  const { data, error } = await supabase.rpc("restock", {
    p_business_id: context.business.id,
    p_product_id: productId,
    p_qty: qty,
    p_unit_cost: unitCost,
    p_supplier_name: readText(formData, "supplier_name", 120),
    p_paid_amount: paidAmount,
    p_due_date: dueDate,
    p_purchased_at: new Date().toISOString(),
    p_notes: readText(formData, "notes", 300),
  });

  if (error) return { error: friendlyError(error.message) };

  const { data: shop } = await supabase.from("products").select("source_key_id, source_name").eq("id", productId).maybeSingle();
  const result = (data ?? {}) as { new_stock?: number; total?: number; debt_id?: string | null };
  const added = formatQty(qty);
  const inStock = formatQty(Number(result.new_stock ?? 0));

  revalidatePath("/inventory");
  revalidatePath(`/inventory/${productId}`);
  revalidatePath("/dashboard");
  revalidatePath("/debts");
  revalidatePath("/reports");

  return {
    productId,
    saved: true,
    message: `${shop?.source_key_id ? `Purchase of ${added} recorded. Now raise the stock number on ${shop.source_name} and it changes here.` : `Stock updated. ${added} added. ${inStock} of ${product.name} now in stock.`}${
      result.debt_id ? " The unpaid part was added to Debts." : ""
    }`,
  };
}

/** A manual stock correction with a written reason (audited, never a silent edit). */
export async function adjustStockAction(
  _prev: InventoryState,
  formData: FormData,
): Promise<InventoryState> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "inventory.edit");
  if (denied) return { error: denied };

  const productId = readText(formData, "product_id", 40);
  if (!isUuid(productId)) return { error: "That product could not be found." };

  const rawDelta = readNumber(formData, "delta");
  if (rawDelta === null || rawDelta === 0) {
    return { error: "Enter how many to add or remove (not zero)." };
  }
  if (Math.abs(rawDelta) > 1_000_000_000) return { error: "That adjustment looks too large." };
  const delta = Math.round(rawDelta * 1000) / 1000;

  const reason = readText(formData, "reason", 200);
  if (!reason || reason.length < 3) return { error: "Give a short reason for the adjustment." };

  const supabase = await createClient();
  const { data: shop } = await supabase.from("products").select("source_key_id, source_name").eq("id", productId).eq("business_id", context.business.id).maybeSingle();
  if (shop?.source_key_id) return { error: `This product's stock comes from ${shop.source_name}. Change it there and it changes here.` };
  const { data, error } = await supabase.rpc("adjust_stock", {
    p_business_id: context.business.id,
    p_product_id: productId,
    p_delta: delta,
    p_reason: reason,
  });

  if (error) return { error: friendlyError(error.message) };

  const result = (data ?? {}) as { stock_qty?: number };
  revalidatePath("/inventory");
  revalidatePath(`/inventory/${productId}`);
  revalidatePath("/dashboard");

  return {
    productId,
    saved: true,
    message: `Stock adjusted to ${formatQty(Number(result.stock_qty ?? 0))}.`,
  };
}
