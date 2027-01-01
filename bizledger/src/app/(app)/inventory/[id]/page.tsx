import {
  Archive,
  Boxes,
  History,
  Package,
  Pencil,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { requireBusiness } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { formatDateTime, formatMoney, formatQty, formatShortDate } from "@/lib/format";
import { can } from "@/lib/permissions";
import { editListing, linkedStoreKey } from "@/lib/store";
import { createClient } from "@/lib/supabase/server";
import { AccessDenied, BackLink } from "@/components/ui/access";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardPad } from "@/components/ui/card";
import { MiniStat } from "@/components/ui/stats";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/ui/states";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { ProductPhoto } from "@/components/inventory/product-photo";
import {
  AdjustStockButton,
  ArchiveProductButton,
  RestockButton,
} from "@/components/inventory/stock-dialogs";

export const metadata = { title: "Product" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MOVEMENT_LABELS: Record<string, string> = {
  opening: "Opening stock",
  sale: "Sold",
  restock: "Restocked",
  adjustment: "Adjustment",
  return: "Customer return",
  void: "Sale voided - stock returned",
  import: "Imported",
};

interface MovementRow {
  id: string;
  kind: string;
  qty_delta: number;
  unit_cost: number | null;
  reference_type: string | null;
  reference_id: string | null;
  note: string | null;
  created_at: string;
}

export default function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProductContent params={params} />
    </Suspense>
  );
}

async function ProductContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { business, role } = await requireBusiness();

  if (!can(role, "inventory.view")) {
    return <AccessDenied />;
  }

  if (!UUID_RE.test(id)) {
    return (
      <EmptyState
        icon={<Package className="size-5" />}
        title="Product not found"
        description="That product link does not look right. Head back to your inventory list."
        action={<Button href="/inventory">All inventory</Button>}
      />
    );
  }

  const supabase = await createClient();
  const canViewCost = can(role, "inventory.viewCost");
  const canEdit = can(role, "inventory.edit");

  const { data: product, error } = await supabase
    .from("products")
    .select(
      "id, name, sku, type, category_id, unit_id, selling_price, track_stock, stock_qty, low_stock_threshold, is_active, created_at, image_url, description, compare_at_price, source_id, source_key_id, source_name",
    )
    .eq("id", id)
    .eq("business_id", business.id)
    .maybeSingle();

  if (error) {
    return (
      <>
        <BackLink href="/inventory">Inventory</BackLink>
        <ErrorState
          title="Could not load this product"
          description={error.message}
          action={
            <Button href="/inventory" variant="secondary">
              Back to inventory
            </Button>
          }
        />
      </>
    );
  }

  if (!product) {
    return (
      <EmptyState
        icon={<Package className="size-5" />}
        title="Product not found"
        description="It may belong to another business, or it was removed from this catalogue."
        action={<Button href="/inventory">All inventory</Button>}
      />
    );
  }

  const productId = String(product.id);
  const name = String(product.name);
  const sku = product.sku === null ? null : String(product.sku);
  const type = String(product.type ?? "product");
  const trackStock = Boolean(product.track_stock);
  const isActive = Boolean(product.is_active);
  const stockQty = Number(product.stock_qty ?? 0);
  const lowThreshold = Number(product.low_stock_threshold ?? 0);
  const sellingPrice = Number(product.selling_price ?? 0);
  const fromShop = product.source_key_id ? String(product.source_name) : null;
  const canRunStore = fromShop && can(role, "keys.manage") && (await linkedStoreKey(business.id)) === product.source_key_id;
  const oldPrice = product.compare_at_price === null ? 0 : Number(product.compare_at_price);

  const [categoryResult, unitResult, costsResult, movementsResult] = await Promise.all([
    product.category_id
      ? supabase
          .from("categories")
          .select("name")
          .eq("id", product.category_id)
          .eq("business_id", business.id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    product.unit_id
      ? supabase
          .from("units")
          .select("name")
          .eq("id", product.unit_id)
          .eq("business_id", business.id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    canViewCost
      ? supabase.rpc("product_costs", { p_business_id: business.id })
      : Promise.resolve({ data: null, error: null }),
    (canViewCost
      ? supabase
          .from("inventory_movements")
          .select("id, kind, qty_delta, unit_cost, reference_type, reference_id, note, created_at")
      : supabase
          .from("inventory_movements")
          .select("id, kind, qty_delta, reference_type, reference_id, note, created_at")
    )
      .eq("product_id", productId)
      .eq("business_id", business.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(50),
  ]);

  const categoryName = categoryResult.data ? String(categoryResult.data.name) : null;
  const unitName = unitResult.data ? String(unitResult.data.name) : null;

  let costPrice: number | null = null;
  let stockValue: number | null = null;
  let costsAvailable = false;
  if (canViewCost && Array.isArray(costsResult.data)) {
    const match = (costsResult.data as Array<Record<string, unknown>>).find(
      (row) => String(row.product_id) === productId,
    );
    if (match) {
      costPrice = Number(match.cost_price ?? 0);
      stockValue = Number(match.stock_value ?? 0);
      costsAvailable = true;
    }
  }
  const movementRows = (movementsResult.data ?? []) as Array<Record<string, unknown>>;
  const movements: MovementRow[] = movementRows.map((row) => ({
    id: String(row.id),
    kind: String(row.kind),
    qty_delta: Number(row.qty_delta ?? 0),
    unit_cost: row.unit_cost === null || row.unit_cost === undefined ? null : Number(row.unit_cost),
    reference_type: row.reference_type === null ? null : String(row.reference_type ?? ""),
    reference_id: row.reference_id === null ? null : String(row.reference_id ?? ""),
    note: row.note === null ? null : String(row.note),
    created_at: String(row.created_at ?? ""),
  }));

  const currency = business.currency;
  const symbol = business.currency_symbol ?? null;
  const money = (value: number) => formatMoney(value, { currency, symbol });

  const isOut = trackStock && stockQty <= 0;
  const isLow = trackStock && stockQty <= lowThreshold;
  const showStockHistory = type === "product" && trackStock;

  return (
    <>
      <div className="no-print">
        <BackLink href="/inventory">Inventory</BackLink>
      </div>

      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-4">
          {product.image_url && <ProductPhoto src={product.image_url} className="size-20 rounded-xl sm:size-24" />}
          <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="page-title">{name}</h1>
            {type === "service" ? (
              <Badge tone="accent">
                <Wrench className="size-3" aria-hidden />
                Service
              </Badge>
            ) : (
              <Badge tone="neutral">Product</Badge>
            )}
            {!isActive && <Badge tone="warning">Archived</Badge>}
            {isActive && trackStock && isOut && <Badge tone="negative">Out of stock</Badge>}
            {isActive && trackStock && !isOut && isLow && <Badge tone="warning">Low stock</Badge>}
          </div>
          <p className="mt-1.5 text-sm text-muted">
            {[
              sku ? `Code ${sku}` : null,
              categoryName,
              unitName ? `Sold by ${unitName}` : null,
            ]
              .filter(Boolean)
              .join(" · ") || (fromShop ? "" : "No code, category or unit set yet.")}
          </p>
          </div>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2 no-print">
            {fromShop && costPrice === 0 && type !== "service" && (
              <Button href={`/inventory/${productId}/edit`}>Add cost price</Button>
            )}
            {trackStock && isActive && (!fromShop || (costPrice ?? 0) > 0) && (
              <>
                <RestockButton
                  productId={productId}
                  productName={name}
                  currentStock={stockQty}
                  currentCost={costPrice}
                  currency={currency}
                  symbol={symbol}
                />
                {!fromShop && <AdjustStockButton
                  productId={productId}
                  productName={name}
                  currentStock={stockQty}
                  unitName={unitName}
                />}
              </>
            )}
            {canRunStore && (
              <Button href={editListing(String(product.source_id))} variant="secondary">
                <Pencil className="size-4" />
                Edit listing
              </Button>
            )}
            <Button href={`/inventory/${productId}/edit`} variant="secondary">
              {!fromShop && <Pencil className="size-4" />}
              {fromShop ? "Cost and alert" : "Edit"}
            </Button>
            {!fromShop && <ArchiveProductButton
              productId={productId}
              productName={name}
              active={isActive}
            />}
          </div>
        )}
      </div>

      {fromShop && (
        <div className="mb-5 rounded-2xl bg-slip-mint px-4 py-3.5 text-slip-ink no-print">
          <p className="font-semibold">{isActive ? `This is your listing on ${fromShop}` : `Not listed on ${fromShop} right now`}</p>
          <p className="mt-0.5 max-w-prose text-sm leading-relaxed">
            The name, photo, price and stock follow {fromShop}. Change them {canRunStore ? "in" : "there"}{" "}
            {canRunStore ? <Link href={editListing(String(product.source_id))} className="font-semibold underline underline-offset-4">your JOVAN store</Link> : null}
            {canRunStore ? " " : ""}and they change here. Sold or restocked anywhere else? Record it here, then update the stock number on {fromShop}.
          </p>
        </div>
      )}
      {product.description && <p className="mb-5 max-w-prose whitespace-pre-line leading-relaxed text-muted">{String(product.description)}</p>}

      {!isActive && !fromShop && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-warning/25 bg-warning-soft px-4 py-3.5 text-sm text-warning no-print">
          <Archive className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="font-semibold">This product is archived.</p>
            <p className="mt-0.5 leading-relaxed">
              It is hidden from the sale screen and product list. Past sales, receipts and stock
              history stay on file, and you can restore it any time.
            </p>
          </div>
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat
          label="Selling price"
          value={money(sellingPrice)}
          hint={oldPrice > sellingPrice ? `Was ${money(oldPrice)}` : "What customers pay"}
          icon={<Boxes className="size-4" />}
        />
        <MiniStat
          label="Stock on hand"
          value={
            type === "service" || !trackStock
              ? "Not counted"
              : `${formatQty(stockQty)}${unitName ? ` ${unitName}` : ""}`
          }
          hint={
            type === "service" || !trackStock
              ? "Sold as often as you like"
              : isOut
                ? "Out of stock - restock to sell"
                : isLow
                  ? `At or below your alert level of ${formatQty(lowThreshold)}`
                  : `Alert when stock reaches ${formatQty(lowThreshold)}`
          }
          tone={isOut ? "negative" : isLow ? "warning" : "default"}
        />

        {canViewCost ? (
          <>
            <MiniStat
              label="Cost price"
              value={costsAvailable && costPrice !== null ? money(costPrice) : "—"}
              hint={
                costsAvailable
                  ? "Average price you paid per unit"
                  : "Cost is not available yet"
              }
            />
            <MiniStat
              label="Stock value at cost"
              value={
                costsAvailable && stockValue !== null && trackStock ? money(stockValue) : "—"
              }
              hint={
                costsAvailable
                  ? "What is on the shelf, at cost"
                  : "Only shown for tracked products"
              }
            />
          </>
        ) : (
          <>
            <MiniStat
              label="Low-stock alert"
              value={
                type === "service" || !trackStock ? "—" : formatQty(lowThreshold)
              }
              hint={
                type === "service" || !trackStock
                  ? "Stock is not counted for this item"
                  : "You are warned at or below this"
              }
            />
            <MiniStat
              label="Category"
              value={categoryName ?? "—"}
              hint="Change it when you edit the product"
            />
          </>
        )}
      </div>

      {canViewCost && !costsAvailable && (
        <div className="mb-5 rounded-2xl border border-border bg-surface-2 px-4 py-3 text-sm text-muted no-print">
          Cost prices, stock value and profit are only available once the cost lookup function
          is installed on your database (migration 0008). Selling and stock still work as
          normal.
        </div>
      )}

      {showStockHistory ? (
        <Card className="overflow-hidden">
          <CardPad className="pb-3">
            <CardHeader
              title="Stock history"
              description={fromShop ? `Sales and purchases, newest first. The number in stock comes from ${fromShop}.` : "Every change to stock, newest first. Nothing is ever silently edited."}
              action={
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-faint">
                  <History className="size-4" aria-hidden />
                  Last 50 movements
                </span>
              }
            />
          </CardPad>

          {movementsResult.error ? (
            <div className="px-4 pb-5 sm:px-5">
              <div className="rounded-xl border border-negative/25 bg-negative-soft px-3.5 py-3 text-sm text-negative">
                Could not load stock history: {movementsResult.error.message}
              </div>
            </div>
          ) : movements.length === 0 ? (
            <div className="px-4 pb-5 sm:px-5">
              <EmptyState
                icon={<History className="size-5" />}
                title="No stock movements yet"
                description="Restocking, sales and adjustments will show up here, with who made each change and why."
                className="py-8"
              />
            </div>
          ) : (
            <Table>
              <THead>
                <TH>When</TH>
                <TH>What happened</TH>
                <TH align="right">Change</TH>
                {canViewCost && <TH align="right">Unit cost</TH>}
                <TH>Note</TH>
              </THead>
              <tbody>
                {movements.map((movement) => {
                  const positive = movement.qty_delta > 0;
                  const saleHref =
                    (movement.kind === "sale" || movement.kind === "void") &&
                    movement.reference_type === "sale" &&
                    movement.reference_id &&
                    UUID_RE.test(movement.reference_id)
                      ? `/sales/${movement.reference_id}`
                      : null;
                  return (
                    <TRow key={movement.id}>
                      <TD label="When" className="whitespace-nowrap text-muted">
                        <span title={formatDateTime(movement.created_at)}>
                          {formatShortDate(movement.created_at)}
                        </span>
                      </TD>
                      <TD label="What happened" className="font-medium">
                        {MOVEMENT_LABELS[movement.kind] ?? movement.kind}
                      </TD>
                      <TD align="right" label="Change">
                        <span
                          className={cn(
                            "tnum text-sm font-semibold",
                            positive ? "text-positive" : "text-negative",
                          )}
                        >
                          {positive ? "+" : "−"}
                          {formatQty(Math.abs(movement.qty_delta))}
                        </span>
                      </TD>
                      {canViewCost && (
                        <TD align="right" label="Unit cost" className="tnum text-muted">
                          {movement.unit_cost !== null ? money(movement.unit_cost) : "—"}
                        </TD>
                      )}
                      <TD label="Note" className="text-muted">
                        {movement.note ?? "—"}
                        {saleHref && (
                          <>
                            {" "}
                            <Link
                              href={saleHref}
                              className="ml-1 font-semibold text-accent-ink hover:underline"
                            >
                              View sale
                            </Link>
                          </>
                        )}
                      </TD>
                    </TRow>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>
      ) : (
        <div className="rounded-2xl border border-dashed border-border-strong bg-surface px-5 py-6 text-sm text-muted">
          <p className="font-semibold text-ink">Stock is not counted for this item.</p>
          <p className="mt-1 max-w-prose leading-relaxed">
            {type === "service"
              ? "Services have no stock, so you can sell them as often as you like and there is nothing to restock."
              : "Turn on “Count this product in stock” in Edit to track how many are left, restock them, and see stock history."}
          </p>
        </div>
      )}
    </>
  );
}
