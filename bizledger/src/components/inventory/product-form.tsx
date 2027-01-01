"use client";

import { CheckCircle2, Package, Wrench } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import {
  createProductAction,
  updateProductAction,
  type InventoryState,
} from "@/actions/inventory";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Card, CardPad, CardHeader } from "@/components/ui/card";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";

export interface InventoryOption {
  id: string;
  name: string;
}

export interface ProductFormValues {
  id: string;
  name: string;
  sku: string | null;
  type: "product" | "service";
  category_id: string | null;
  unit_id: string | null;
  selling_price: number;
  /** Null for staff who cannot see costs, or when the RPC is unavailable. */
  cost_price: number | null;
  track_stock: boolean;
  stock_qty: number;
  low_stock_threshold: number;
  /** The connected shop it is listed on, which decides the name, price and stock. */
  from_shop?: string | null;
}

const initialState: InventoryState = {};

export function ProductForm(props: {
  mode: "create" | "edit";
  product?: ProductFormValues;
  categories: InventoryOption[];
  units: InventoryOption[];
  canViewCost: boolean;
  symbol: string | null;
}) {
  const [attempt, setAttempt] = useState(0);
  return <ProductFormInner key={attempt} {...props} onReset={() => setAttempt((n) => n + 1)} />;
}

function ProductFormInner({
  mode,
  product,
  categories,
  units,
  canViewCost,
  symbol,
  onReset,
}: {
  mode: "create" | "edit";
  product?: ProductFormValues;
  categories: InventoryOption[];
  units: InventoryOption[];
  canViewCost: boolean;
  symbol: string | null;
  onReset: () => void;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(
    mode === "create" ? createProductAction : updateProductAction,
    initialState,
  );
  const [type, setType] = useState<"product" | "service">(product?.type ?? "product");
  const [trackStock, setTrackStock] = useState(
    product ? product.track_stock : true,
  );
  const saved = Boolean(state.saved);

  useEffect(() => {
    if (saved && mode === "edit" && state.productId) {
      router.push(`/inventory/${state.productId}`);
    }
  }, [saved, mode, state.productId, router]);

  if (saved && mode === "create") {
    return (
      <Card className="mx-auto max-w-lg">
        <CardPad className="space-y-5 text-center">
          <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-positive-soft text-positive">
            <CheckCircle2 className="size-8" />
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight">Product added</h2>
            <p className="mt-1 text-sm text-muted">
              {state.message ?? "It is ready to sell and shows up on the sale screen straight away."}
            </p>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Button href={`/inventory/${state.productId}`} size="lg">
              View product
            </Button>
            <Button type="button" variant="secondary" size="lg" onClick={onReset}>
              Add another
            </Button>
          </div>
          <Button href="/inventory" variant="ghost" size="sm">
            Back to inventory
          </Button>
        </CardPad>
      </Card>
    );
  }

  const prefix = symbol ?? "";
  const shop = product?.from_shop ? product : null;

  return (
    <form action={action} className="mx-auto max-w-2xl space-y-5">
      {mode === "edit" && product && <input type="hidden" name="product_id" value={product.id} />}
      <input type="hidden" name="type" value={type} />
      {shop && (
        <>
          <input type="hidden" name="name" value={shop.name} />
          <input type="hidden" name="category_id" value={shop.category_id ?? ""} />
          <input type="hidden" name="selling_price" value={shop.selling_price} />
          {shop.track_stock && <input type="hidden" name="track_stock" value="on" />}
        </>
      )}

      <Card hidden={Boolean(shop)}>
        <CardPad className="space-y-4">
          <Field label="Name" htmlFor="product-name">
            <Input
              id="product-name"
              name={shop ? undefined : "name"}
              required
              minLength={2}
              maxLength={160}
              defaultValue={product?.name ?? ""}
              placeholder="e.g. Bottle of Coke 50cl"
              size="lg"
              autoComplete="off"
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 text-sm font-medium">What are you selling?</p>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Product type">
                <button
                  type="button"
                  onClick={() => setType("product")}
                  aria-pressed={type === "product"}
                  className={cn(
                    "flex h-11 items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition-colors",
                    type === "product"
                      ? "border-accent bg-accent text-white"
                      : "border-border-strong bg-surface text-ink hover:bg-surface-2",
                  )}
                >
                  <Package className="size-4" />
                  Product
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setType("service");
                    setTrackStock(false);
                  }}
                  aria-pressed={type === "service"}
                  className={cn(
                    "flex h-11 items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition-colors",
                    type === "service"
                      ? "border-accent bg-accent text-white"
                      : "border-border-strong bg-surface text-ink hover:bg-surface-2",
                  )}
                >
                  <Wrench className="size-4" />
                  Service
                </button>
              </div>
            </div>

            <Field label="Code / SKU" htmlFor="product-sku" hint="Optional">
              <Input
                id="product-sku"
                name="sku"
                maxLength={60}
                defaultValue={product?.sku ?? ""}
                placeholder="e.g. COKE-50"
                autoComplete="off"
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category" htmlFor="product-category">
              <Select
                id="product-category"
                name={shop ? undefined : "category_id"}
                defaultValue={product?.category_id ?? ""}
              >
                <option value="">No category</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Unit" htmlFor="product-unit" hint="e.g. piece, kg, hour">
              <Select id="product-unit" name="unit_id" defaultValue={product?.unit_id ?? ""}>
                <option value="">No unit</option>
                {units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </CardPad>
      </Card>

      <Card>
        <CardPad className="space-y-4">
          <CardHeader
            title="Price"
            description={shop ? `Selling for ${prefix}${shop.selling_price.toLocaleString("en-NG")} on ${shop.from_shop}. Cost is what you paid for it, and only your team sees it.` : "The selling price is what customers see. Cost is what you paid for it."}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            {!shop && <Field label="Selling price" htmlFor="product-selling-price">
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-faint">
                  {prefix}
                </span>
                <Input
                  id="product-selling-price"
                  name="selling_price"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  required
                  defaultValue={product ? product.selling_price : ""}
                  placeholder="0.00"
                  className={cn("tnum pl-8 font-semibold", prefix.length > 1 && "pl-12")}
                />
              </div>
            </Field>}

            {canViewCost && (
              <Field
                label="Cost price"
                htmlFor="product-cost-price"
                hint={mode === "edit" ? "What you pay per unit" : "Optional - 0 if free"}
              >
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-faint">
                    {prefix}
                  </span>
                  <Input
                    id="product-cost-price"
                    name="cost_price"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    defaultValue={
                      product?.cost_price !== null && product?.cost_price !== undefined
                        ? product.cost_price
                        : ""
                    }
                    placeholder="0.00"
                    className={cn("tnum pl-8", prefix.length > 1 && "pl-12")}
                  />
                </div>
                {mode === "edit" && (
                  <p className="mt-1.5 text-xs text-muted">
                    Leave blank to keep the current cost. Restocking updates this automatically to
                    the average you paid.
                  </p>
                )}
              </Field>
            )}
          </div>

          {!canViewCost && (
            <p className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-xs text-muted">
              Cost prices and profit are only shown to managers and owners.
            </p>
          )}
        </CardPad>
      </Card>

      <Card>
        <CardPad className="space-y-4">
          <CardHeader
            title="Stock"
            description={
              type === "service"
                ? "Services are not counted as stock - you can sell them as often as you like."
                : "Track how many are left and get a nudge when stock runs low."
            }
          />

          {type === "product" && (
            <>
              {!shop && <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border-strong bg-surface p-3.5 text-sm">
                <input
                  type="checkbox"
                  name="track_stock"
                  checked={trackStock}
                  onChange={(e) => setTrackStock(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]"
                />
                <span>
                  <span className="block font-semibold">Count this product in stock</span>
                  <span className="block text-xs leading-relaxed text-muted">
                    Every sale reduces the count. Turn this off for made-to-order items or items
                    you do not want to count.
                  </span>
                </span>
              </label>}

              {trackStock && (
                <div className="grid gap-4 sm:grid-cols-2">
                  {mode === "create" && (
                    <Field
                      label="How many do you have now?"
                      htmlFor="product-opening-stock"
                      hint="Optional"
                    >
                      <Input
                        id="product-opening-stock"
                        name="stock_qty"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        defaultValue="0"
                        className="tnum"
                      />
                    </Field>
                  )}
                  <Field
                    label="Tell me when stock gets down to"
                    htmlFor="product-low-threshold"
                    hint="Low stock alert"
                  >
                    <Input
                      id="product-low-threshold"
                      name="low_stock_threshold"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      defaultValue={product ? product.low_stock_threshold : 3}
                      className="tnum"
                    />
                  </Field>
                </div>
              )}

              {mode === "edit" && !shop && (
                <p className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-xs leading-relaxed text-muted">
                  To change how many you have, use <strong>Restock</strong> when new stock arrives or{" "}
                  <strong>Adjust stock</strong> to correct a count on the product page. Every change
                  is logged.
                </p>
              )}
            </>
          )}
        </CardPad>
      </Card>

      {state.error && <FormMessage>{state.error}</FormMessage>}
      {state.message && !state.error && mode === "edit" && (
        <FormMessage type="success">{state.message} Taking you back…</FormMessage>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
        <Button
          href={mode === "create" ? "/inventory" : `/inventory/${product?.id ?? ""}`}
          variant="secondary"
        >
          Cancel
        </Button>
        <Button type="submit" size="lg" loading={pending} className="sm:min-w-44">
          {pending ? "Saving…" : mode === "create" ? "Add product" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
