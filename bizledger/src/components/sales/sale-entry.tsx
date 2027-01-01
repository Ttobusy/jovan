"use client";

import {
  CheckCircle2,
  Minus,
  Plus,
  Receipt,
  Search,
  ShoppingCart,
  Trash2,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useActionState, useMemo, useRef, useState, type ReactNode } from "react";
import { recordSaleAction, type SaleActionState } from "@/actions/sales";
import { computeSaleTotals } from "@/lib/accounting";
import { cn } from "@/lib/cn";
import { formatMoney, formatQty } from "@/lib/format";
import { ProductPhoto } from "@/components/inventory/product-photo";
import { Button } from "@/components/ui/button";
import { Card, CardPad, CardHeader } from "@/components/ui/card";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";

export interface SaleProduct {
  id: string;
  name: string;
  sku: string | null;
  selling_price: number;
  type: string;
  track_stock: boolean;
  stock_qty: number;
  unit_name: string | null;
  image_url?: string | null;
}

export interface SalePaymentMethod {
  id: string;
  name: string;
  kind: string;
}

export interface SaleCustomer {
  id: string;
  name: string;
  phone: string | null;
}

interface Line {
  key: string;
  productId: string | null;
  name: string;
  sku: string | null;
  qty: number;
  priceStr: string;
  discountStr: string;
  /** null = stock is not tracked (service or custom line). */
  stockQty: number | null;
  unitName: string | null;
  custom: boolean;
}

const initialState: SaleActionState = {};

function toAmount(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function plainNumber(value: number): string {
  return Number.isFinite(value) ? String(Math.round(value * 100) / 100) : "0";
}

export function SaleEntry({
  products,
  methods,
  customers,
  taxRate,
  currency,
  symbol,
  canDiscount,
  businessName,
}: {
  products: SaleProduct[];
  methods: SalePaymentMethod[];
  customers: SaleCustomer[];
  taxRate: number;
  currency: string;
  symbol: string | null;
  canDiscount: boolean;
  businessName: string;
}) {
  const [attempt, setAttempt] = useState(0);
  return (
    <SaleEntryInner
      key={attempt}
      products={products}
      methods={methods}
      customers={customers}
      taxRate={taxRate}
      currency={currency}
      symbol={symbol}
      canDiscount={canDiscount}
      businessName={businessName}
      onNewSale={() => setAttempt((n) => n + 1)}
    />
  );
}

function SaleEntryInner({
  products,
  methods,
  customers,
  taxRate,
  currency,
  symbol,
  canDiscount,
  businessName,
  onNewSale,
}: {
  products: SaleProduct[];
  methods: SalePaymentMethod[];
  customers: SaleCustomer[];
  taxRate: number;
  currency: string;
  symbol: string | null;
  canDiscount: boolean;
  businessName: string;
  onNewSale: () => void;
}) {
  const [state, action, pending] = useActionState(recordSaleAction, initialState);

  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [orderDiscountStr, setOrderDiscountStr] = useState("");
  const [credit, setCredit] = useState(false);
  const [amountTouched, setAmountTouched] = useState(false);
  const [amountInput, setAmountInput] = useState("");
  const [methodId, setMethodId] = useState(methods[0]?.id ?? "");
  const [customerId, setCustomerId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const keyRef = useRef(0);

  const money = (value: number) => formatMoney(value, { currency, symbol });

  const selectedMethod = methods.find((m) => m.id === methodId) ?? methods[0] ?? null;

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(term) ||
        (p.sku ?? "").toLowerCase().includes(term),
    );
  }, [products, query]);

  const totalsResult = useMemo(() => {
    const orderDiscount = canDiscount ? toAmount(orderDiscountStr) : 0;
    try {
      const totals = computeSaleTotals({
        lines: lines.map((line) => ({
          qty: line.qty,
          unitPrice: toAmount(line.priceStr),
          unitDiscount: canDiscount ? toAmount(line.discountStr) : 0,
        })),
        orderDiscount,
        taxRate,
      });
      return { totals, error: null as string | null };
    } catch (error) {
      return { totals: computeSaleTotals({ lines: [] }), error: (error as Error).message };
    }
  }, [lines, orderDiscountStr, canDiscount, taxRate]);

  const totals = totalsResult.totals;

  const paid = credit
    ? 0
    : amountTouched
      ? Math.min(totals.total, Math.max(0, Number(amountInput) || 0))
      : totals.total;
  const balance = Math.max(0, Math.round((totals.total - paid) * 100) / 100);
  const typedTooMuch = !credit && amountTouched && (Number(amountInput) || 0) > totals.total + 0.001;
  const amountDisplay = credit ? "0" : amountTouched ? amountInput : totals.total > 0 ? plainNumber(totals.total) : "";

  const selectedCustomer = customers.find((c) => c.id === customerId) ?? null;

  function addProduct(product: SaleProduct) {
    const stockQty = product.track_stock ? Number(product.stock_qty) : null;
    const existing = lines.find(
      (line) => line.productId === product.id && !line.custom,
    );
    const wanted = (existing?.qty ?? 0) + 1;
    if (stockQty !== null && wanted > stockQty + 0.0001) {
      setNotice(
        stockQty <= 0
          ? `“${product.name}” is out of stock. Restock it from Inventory first.`
          : `Only ${formatQty(stockQty)} of “${product.name}” left in stock.`,
      );
      return;
    }
    setNotice(null);
    if (existing) {
      setLines((current) =>
        current.map((line) =>
          line.key === existing.key ? { ...line, qty: wanted } : line,
        ),
      );
      return;
    }
    setLines((current) => [
      ...current,
      {
        key: `line-${++keyRef.current}`,
        productId: product.id,
        name: product.name,
        sku: product.sku,
        qty: 1,
        priceStr: plainNumber(product.selling_price),
        discountStr: "",
        stockQty,
        unitName: product.unit_name,
        custom: false,
      },
    ]);
  }

  function addCustomLine() {
    setNotice(null);
    setLines((current) => [
      ...current,
      {
        key: `line-${++keyRef.current}`,
        productId: null,
        name: "",
        sku: null,
        qty: 1,
        priceStr: "",
        discountStr: "",
        stockQty: null,
        unitName: null,
        custom: true,
      },
    ]);
  }

  function updateLine(key: string, patch: Partial<Line>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  function stepQty(line: Line, delta: number) {
    const next = Math.round((line.qty + delta) * 1000) / 1000;
    if (next <= 0) {
      setNotice(null);
      setLines((current) => current.filter((l) => l.key !== line.key));
      return;
    }
    if (line.stockQty !== null && next > line.stockQty + 0.0001) {
      setNotice(`Only ${formatQty(line.stockQty)} of “${line.name}” left in stock.`);
      return;
    }
    setNotice(null);
    updateLine(line.key, { qty: next });
  }

  function removeLine(key: string) {
    setNotice(null);
    setLines((current) => current.filter((line) => line.key !== key));
  }

  const paymentMethods = methods.length > 0 ? methods : [{ id: "cash", name: "Cash", kind: "cash" }];

  // ---- Success screen -----------------------------------------------------
  if (state.saleId) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardPad className="space-y-5 text-center">
          <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-positive-soft text-positive">
            <CheckCircle2 className="size-8" />
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight">Sale saved</h2>
            <p className="mt-1 text-sm text-muted">
              Receipt <span className="font-semibold text-ink">{state.invoiceNo}</span> was recorded
              for {businessName}.
            </p>
          </div>

          <dl className="space-y-2 rounded-2xl bg-surface-2 p-4 text-left text-sm">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">Total</dt>
              <dd className="tnum text-lg font-bold">{money(Number(state.total ?? 0))}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">Paid now</dt>
              <dd className="tnum font-semibold">{money(Number(state.amountPaid ?? 0))}</dd>
            </div>
            {Number(state.total ?? 0) - Number(state.amountPaid ?? 0) > 0.005 && (
              <div className="flex items-center justify-between gap-3 border-t border-border pt-2">
                <dt className="text-muted">Balance owed</dt>
                <dd className="tnum font-semibold text-warning">
                  {money(Number(state.total ?? 0) - Number(state.amountPaid ?? 0))}
                </dd>
              </div>
            )}
          </dl>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <Button href={`/sales/${state.saleId}`} size="lg">
              <Receipt className="size-4" />
              View receipt
            </Button>
            <Button type="button" variant="secondary" size="lg" onClick={onNewSale}>
              <Plus className="size-4" />
              New sale
            </Button>
          </div>
          <Link
            href="/sales"
            className="inline-block text-sm font-semibold text-accent-ink hover:underline"
          >
            Back to sales
          </Link>
        </CardPad>
      </Card>
    );
  }

  // ---- Entry screen ---------------------------------------------------------
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
      <form
        id="sale-form"
        action={action}
        className="min-w-0 space-y-5"
        onSubmit={(event) => {
          if (lines.length === 0 || totalsResult.error) event.preventDefault();
        }}
      >
        <input
          type="hidden"
          name="items"
          value={JSON.stringify(
            lines.map((line) => ({
              product_id: line.productId,
              name: line.name,
              sku: line.sku,
              qty: line.qty,
              unit_price: toAmount(line.priceStr),
              unit_discount: canDiscount ? toAmount(line.discountStr) : 0,
            })),
          )}
        />
        <input type="hidden" name="order_discount" value={canDiscount ? toAmount(orderDiscountStr) : 0} />
        <input type="hidden" name="credit" value={credit ? "true" : ""} />
        <input type="hidden" name="amount_paid" value={paid} />
        <input type="hidden" name="method_kind" value={credit ? "credit" : (selectedMethod?.kind ?? "cash")} />
        <input type="hidden" name="method_name" value={credit ? "Credit" : (selectedMethod?.name ?? "Cash")} />
        <input type="hidden" name="customer_id" value={customerId} />
        <input type="hidden" name="customer_name" value={customerId ? "" : customerName} />
        <input type="hidden" name="customer_phone" value={customerId ? "" : customerPhone} />
        <input type="hidden" name="notes" value={notes} />

        {/* Catalogue ------------------------------------------------------- */}
        <Card>
          <CardPad className="space-y-3">
            <div>
              <label htmlFor="sale-search" className="mb-1.5 block text-sm font-semibold">
                What are you selling?
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-faint"
                  aria-hidden
                />
                <Input
                  id="sale-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (filtered.length === 1) addProduct(filtered[0]);
                    }
                  }}
                  placeholder="Search products or scan a SKU…"
                  className="pl-10"
                  autoComplete="off"
                  enterKeyHint="done"
                />
              </div>
              <p className="mt-1.5 text-xs text-muted">
                Tap an item to add it. Press Enter when only one item matches.
              </p>
            </div>

            {products.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border-strong px-4 py-5 text-center text-sm text-muted">
                <p className="font-medium text-ink">Your catalogue is empty</p>
                <p className="mt-1">
                  Add products once and they show up here every time.{" "}
                  <Link href="/inventory/new" className="font-semibold text-accent-ink hover:underline">
                    Add a product
                  </Link>{" "}
                  - or add a one-off line below.
                </p>
              </div>
            ) : filtered.length === 0 ? (
              <div className="rounded-xl bg-surface-2 px-4 py-4 text-center text-sm text-muted">
                Nothing matches “{query}”. Try another name, or add a one-off line below.
              </div>
            ) : (
              <div className="grid max-h-[340px] grid-cols-2 gap-2 overflow-y-auto overflow-x-hidden pr-2 pt-2 scrollbar-thin sm:grid-cols-3">
                {filtered.map((product) => {
                  const inCart = lines.find(
                    (line) => line.productId === product.id && !line.custom,
                  );
                  const out =
                    product.track_stock && Number(product.stock_qty) <= 0;
                  const atLimit =
                    product.track_stock &&
                    inCart !== undefined &&
                    inCart.qty >= Number(product.stock_qty);
                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => addProduct(product)}
                      disabled={out || atLimit}
                      aria-label={`Add ${product.name}`}
                      className={cn(
                        "group relative flex min-h-20 flex-col justify-between rounded-xl border p-3 text-left transition-all",
                        inCart
                          ? "border-accent bg-accent-soft"
                          : "border-border bg-surface hover:border-accent/60 hover:bg-surface-2",
                        "active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55",
                      )}
                    >
                      <span className="flex items-start gap-2.5">
                        {product.image_url && <ProductPhoto src={product.image_url} />}
                        <span className="line-clamp-2 min-w-0 text-sm font-semibold leading-snug">{product.name}</span>
                      </span>
                      <span className="mt-2 flex items-end justify-between gap-1">
                        <span className="tnum text-xs font-bold text-ink">
                          {money(Number(product.selling_price))}
                        </span>
                        {product.track_stock ? (
                          <span
                            className={cn(
                              "text-[11px] font-semibold",
                              out
                                ? "text-negative"
                                : Number(product.stock_qty) <= 3
                                  ? "text-warning"
                                  : "text-faint",
                            )}
                          >
                            {out ? "Out of stock" : `${formatQty(Number(product.stock_qty))} left`}
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium text-faint">Service</span>
                        )}
                      </span>
                      {inCart && (
                        <span className="absolute -right-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full bg-accent text-xs font-bold text-white shadow">
                          {formatQty(inCart.qty)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={addCustomLine}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-dashed border-border-strong px-3 text-sm font-semibold text-muted transition-colors hover:border-accent hover:text-accent-ink"
              >
                <Plus className="size-4" />
                Add a one-off item
              </button>
              {notice && (
                <p role="status" className="text-sm font-medium text-warning">
                  {notice}
                </p>
              )}
            </div>
          </CardPad>
        </Card>

        {/* Lines ----------------------------------------------------------- */}
        <Card>
          <CardHeader
            title="This sale"
            description={
              lines.length === 0
                ? "Nothing added yet"
                : `${lines.length} item${lines.length === 1 ? "" : "s"}`
            }
            className="px-4 pt-4 sm:px-5 sm:pt-5"
          />
          <div className="mt-3">
            {lines.length === 0 ? (
              <div className="px-4 pb-5 text-sm text-muted sm:px-5">
                <div className="flex items-center gap-3 rounded-xl bg-surface-2 px-4 py-4">
                  <ShoppingCart className="size-5 shrink-0 text-faint" aria-hidden />
                  <span>Tap a product above and it will appear here.</span>
                </div>
              </div>
            ) : (
              <ul className="divide-y divide-border border-t border-border">
                {lines.map((line) => {
                  const lineTotal =
                    Math.max(0, toAmount(line.priceStr) - (canDiscount ? toAmount(line.discountStr) : 0)) *
                    line.qty;
                  return (
                    <li key={line.key} className="px-4 py-3 sm:px-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          {line.custom ? (
                            <Input
                              value={line.name}
                              onChange={(e) => updateLine(line.key, { name: e.target.value })}
                              placeholder="Item name (e.g. Delivery)"
                              aria-label="Item name"
                              size="sm"
                              className="max-w-xs font-semibold"
                            />
                          ) : (
                            <p className="font-semibold leading-snug">{line.name}</p>
                          )}
                          <p className="mt-0.5 text-xs text-muted">
                            {line.unitName ? `${line.unitName} · ` : ""}
                            {money(toAmount(line.priceStr))} each
                            {canDiscount && toAmount(line.discountStr) > 0
                              ? ` · ${money(toAmount(line.discountStr))} off each`
                              : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeLine(line.key)}
                          aria-label={`Remove ${line.name || "item"}`}
                          className="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted transition-colors hover:bg-negative-soft hover:text-negative"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-end gap-2.5">
                        {/* Quantity stepper */}
                        <div className="flex items-center rounded-xl border border-border-strong bg-surface">
                          <button
                            type="button"
                            onClick={() => stepQty(line, -1)}
                            aria-label={`Reduce quantity of ${line.name || "item"}`}
                            className="flex size-10 items-center justify-center rounded-l-xl text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                          >
                            <Minus className="size-4" />
                          </button>
                          <span
                            className="tnum flex h-10 min-w-10 items-center justify-center px-1 text-sm font-bold"
                            aria-live="polite"
                          >
                            {formatQty(line.qty)}
                          </span>
                          <button
                            type="button"
                            onClick={() => stepQty(line, 1)}
                            aria-label={`Increase quantity of ${line.name || "item"}`}
                            className="flex size-10 items-center justify-center rounded-r-xl text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                          >
                            <Plus className="size-4" />
                          </button>
                        </div>

                        <div className="w-24">
                          <label
                            htmlFor={`price-${line.key}`}
                            className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wide text-faint"
                          >
                            Price each
                          </label>
                          <Input
                            id={`price-${line.key}`}
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="0.01"
                            size="sm"
                            value={line.priceStr}
                            onChange={(e) => updateLine(line.key, { priceStr: e.target.value })}
                            className="tnum"
                          />
                        </div>

                        {canDiscount && (
                          <div className="w-24">
                            <label
                              htmlFor={`discount-${line.key}`}
                              className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wide text-faint"
                            >
                              Off each
                            </label>
                            <Input
                              id={`discount-${line.key}`}
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="0.01"
                              size="sm"
                              placeholder="0"
                              value={line.discountStr}
                              onChange={(e) =>
                                updateLine(line.key, { discountStr: e.target.value })
                              }
                              className="tnum"
                            />
                          </div>
                        )}

                        <div className="ml-auto text-right">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">
                            Line total
                          </p>
                          <p className="tnum text-sm font-bold">{money(lineTotal)}</p>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>

        {/* Notes ----------------------------------------------------------- */}
        <Card>
          <CardPad className="space-y-4">
            <Field label="Note on this sale" htmlFor="sale-notes" hint="Optional">
              <Textarea
                id="sale-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={500}
                placeholder="e.g. Delivered to Yaba office"
                className="min-h-16"
              />
            </Field>
          </CardPad>
        </Card>
      </form>

      {/* Summary / payment column ------------------------------------------- */}
      <aside className="space-y-5 lg:sticky lg:top-20">
        {state.error && <FormMessage>{state.error}</FormMessage>}

        <Card>
          <CardPad className="space-y-4">
            <CardHeader title="Payment" description="How much did you collect now?" />

            {/* Payment methods */}
            <div>
              <p className="mb-1.5 text-sm font-medium">Method</p>
              <div className="flex flex-wrap gap-2">
                {paymentMethods.map((method) => {
                  const active = !credit && method.id === (selectedMethod?.id ?? "");
                  return (
                    <button
                      key={method.id}
                      type="button"
                      disabled={credit}
                      onClick={() => setMethodId(method.id)}
                      aria-pressed={active}
                      className={cn(
                        "h-11 rounded-xl border px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                        active
                          ? "border-accent bg-accent text-white"
                          : "border-border-strong bg-surface text-ink hover:bg-surface-2",
                      )}
                    >
                      {method.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Credit toggle */}
            <label
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors",
                credit
                  ? "border-warning/50 bg-warning-soft"
                  : "border-border-strong bg-surface hover:bg-surface-2",
              )}
            >
              <input
                type="checkbox"
                checked={credit}
                onChange={(e) => {
                  setCredit(e.target.checked);
                  setAmountTouched(false);
                  setAmountInput("");
                }}
                className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]"
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">Pay later (credit)</span>
                <span className="block text-xs leading-relaxed text-muted">
                  Nobody pays now. The unpaid balance is saved under Debts so you can chase it
                  later.
                </span>
              </span>
            </label>

            <Field
              label="Amount paid now"
              htmlFor="amount-paid"
              hint={credit ? "Credit sale" : undefined}
            >
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-faint">
                  {symbol ?? ""}
                </span>
                <Input
                  id="amount-paid"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max={totals.total}
                  step="0.01"
                  disabled={credit}
                  value={amountDisplay}
                  onChange={(e) => {
                    setAmountTouched(true);
                    setAmountInput(e.target.value);
                  }}
                  onFocus={(e) => e.currentTarget.select()}
                  className={cn("tnum pl-8 font-semibold", (symbol ?? "").length > 1 && "pl-12")}
                />
              </div>
              {!credit && totals.total > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <MiniChip
                    active={paid >= totals.total - 0.001}
                    onClick={() => {
                      setAmountTouched(false);
                    }}
                  >
                    Full {money(totals.total)}
                  </MiniChip>
                  <MiniChip
                    active={paid === 0}
                    onClick={() => {
                      setAmountTouched(true);
                      setAmountInput("0");
                    }}
                  >
                    Nothing now
                  </MiniChip>
                  {paid > 0 && paid < totals.total - 0.001 && (
                    <MiniChip
                      active
                      onClick={() => {
                        setAmountTouched(true);
                        setAmountInput(plainNumber(Math.round((totals.total - paid) * 100) / 100));
                      }}
                    >
                      Pay rest {money(Math.round((totals.total - paid) * 100) / 100)}
                    </MiniChip>
                  )}
                </div>
              )}
            </Field>

            {typedTooMuch && (
              <p className="text-xs font-medium text-warning">
                That is more than the total - only {money(totals.total)} will be recorded as paid.
              </p>
            )}

            {/* Totals */}
            <dl className="space-y-1.5 border-t border-border pt-3.5 text-sm">
              <TotalRow label="Subtotal" value={money(totals.subtotal)} />
              {totals.discountTotal > 0 && (
                <TotalRow label="Discount" value={`− ${money(totals.discountTotal)}`} tone="positive" />
              )}
              {taxRate > 0 && (
                <TotalRow label={`Tax (${taxRate}%)`} value={money(totals.taxAmount)} />
              )}
              <div className="flex items-center justify-between gap-3 border-t border-border pt-2.5">
                <dt className="text-base font-bold">Total</dt>
                <dd className="tnum text-2xl font-bold tracking-tight">{money(totals.total)}</dd>
              </div>
              {totals.total > 0 && (
                <div className="flex items-center justify-between gap-3 text-xs">
                  <dt className="text-muted">
                    {balance <= 0.005
                      ? "Paid in full"
                      : paid > 0
                        ? "Part paid - balance owed"
                        : "Unpaid - goes to Debts"}
                  </dt>
                  <dd
                    className={cn(
                      "tnum font-semibold",
                      balance <= 0.005 ? "text-positive" : "text-warning",
                    )}
                  >
                    {balance <= 0.005 ? money(paid) : `${money(balance)} left`}
                  </dd>
                </div>
              )}
            </dl>
          </CardPad>
        </Card>

        {/* Customer */}
        <Card>
          <CardPad>
            <details className="group" open={Boolean(customerId || customerName || customerPhone)}>
              <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold">
                <UserRound className="size-4 text-muted" aria-hidden />
                Customer
                <span className="ml-auto text-xs font-normal text-muted">
                  {selectedCustomer
                    ? selectedCustomer.name
                    : customerName.trim()
                      ? customerName.trim()
                      : "Walk-in (optional)"}
                </span>
              </summary>
              <div className="mt-3 space-y-3">
                <Field label="Existing customer" htmlFor="customer-existing">
                  <Select
                    id="customer-existing"
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                  >
                    <option value="">New or walk-in customer</option>
                    {customers.map((customer) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.name}
                        {customer.phone ? ` · ${customer.phone}` : ""}
                      </option>
                    ))}
                  </Select>
                </Field>
                {!customerId && (
                  <>
                    <Field label="Name" htmlFor="customer-name">
                      <Input
                        id="customer-name"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="e.g. Ada Okoye"
                        maxLength={160}
                        autoComplete="off"
                      />
                    </Field>
                    <Field label="Phone (for WhatsApp reminders)" htmlFor="customer-phone">
                      <Input
                        id="customer-phone"
                        type="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="e.g. 0803 123 4567"
                        maxLength={40}
                        autoComplete="off"
                      />
                    </Field>
                    <p className="text-xs text-muted">
                      Their name and phone are remembered for next time. Leave blank for a walk-in.
                    </p>
                  </>
                )}
              </div>
            </details>
          </CardPad>
        </Card>

        {/* Discount (manager+) */}
        {canDiscount && (
          <Card>
            <CardPad>
              <Field
                label="Discount on the whole sale"
                htmlFor="order-discount"
                hint="Optional"
                error={totalsResult.error}
              >
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-faint">
                    {symbol ?? ""}
                  </span>
                  <Input
                    id="order-discount"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    placeholder="0"
                    value={orderDiscountStr}
                    onChange={(e) => setOrderDiscountStr(e.target.value)}
                    className={cn("tnum pl-8", (symbol ?? "").length > 1 && "pl-12")}
                  />
                </div>
              </Field>
            </CardPad>
          </Card>
        )}

        <Button
          type="submit"
          form="sale-form"
          size="lg"
          block
          loading={pending}
          disabled={lines.length === 0 || Boolean(totalsResult.error)}
          className="hidden lg:inline-flex"
        >
          {pending
            ? "Saving sale…"
            : totals.total > 0
              ? `Save sale · ${money(totals.total)}`
              : "Save sale"}
        </Button>
        <p className="hidden text-center text-xs text-faint lg:block">
          Stock, cash and profit update the moment you save.
        </p>
      </aside>

      {/* Mobile sticky save bar */}
      {lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-16 z-30 border-t border-border bg-surface/95 px-4 py-2.5 shadow-[0_-8px_24px_-16px_rgb(11_37_69/0.4)] backdrop-blur lg:hidden no-print">
          <div className="mx-auto flex max-w-lg items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">Total</p>
              <p className="tnum truncate text-lg font-bold leading-tight">{money(totals.total)}</p>
            </div>
            <Button
              type="submit"
              form="sale-form"
              size="lg"
              loading={pending}
              disabled={Boolean(totalsResult.error)}
              className="min-w-36"
            >
              {pending ? "Saving…" : "Save sale"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function MiniChip({
  active,
  onClick,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors",
        active
          ? "border-accent bg-accent-soft text-accent-ink"
          : "border-border bg-surface text-muted hover:border-border-strong hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

function TotalRow({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "positive" | "negative";
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd
        className={cn(
          "tnum font-semibold",
          tone === "positive" && "text-positive",
          tone === "negative" && "text-negative",
        )}
      >
        {value}
      </dd>
    </div>
  );
}
