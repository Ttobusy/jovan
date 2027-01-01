import { Archive, Package, PackagePlus, Plus, Search, Wrench } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { requireBusiness } from "@/lib/auth";
import { formatMoney, formatQty } from "@/lib/format";
import { can } from "@/lib/permissions";
import { ADD_LISTING, linkedStore } from "@/lib/store";
import { createClient } from "@/lib/supabase/server";
import { ProductPhoto } from "@/components/inventory/product-photo";
import { AccessDenied } from "@/components/ui/access";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ChipLink, ChipRow } from "@/components/ui/chips";
import { MiniStat } from "@/components/ui/stats";
import { EmptyState, ErrorState, PageHeader, PageSkeleton } from "@/components/ui/states";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";

export const metadata = { title: "Inventory" };

const FILTERS = [
  { key: "all", label: "All" },
  { key: "low", label: "Low stock" },
  { key: "out", label: "Out of stock" },
  { key: "services", label: "Services" },
  { key: "archived", label: "Archived" },
] as const;

type FilterKey = (typeof FILTERS)[number]["key"];

const SORTS = [
  { key: "name", label: "Name A-Z" },
  { key: "stock", label: "Lowest stock" },
  { key: "value", label: "Highest stock value" },
] as const;

type SortKey = (typeof SORTS)[number]["key"];

interface ProductRow {
  id: string;
  name: string;
  sku: string | null;
  type: string;
  selling_price: number;
  track_stock: boolean;
  stock_qty: number;
  low_stock_threshold: number;
  is_active: boolean;
  unit_name: string | null;
  image_url: string | null;
  compare_at_price: number | null;
  from_shop: string | null;
}

interface CostInfo {
  cost_price: number;
  stock_value: number;
}

function currentHref(
  params: Record<string, string | undefined>,
  changes: Record<string, string | undefined>,
): string {
  const sp = new URLSearchParams();
  for (const key of ["filter", "sort", "q"]) {
    const value = params[key];
    if (value) sp.set(key, value);
  }
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined || value === "") sp.delete(key);
    else sp.set(key, value);
  }
  const qs = sp.toString();
  return qs ? `/inventory?${qs}` : "/inventory";
}

export default function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <InventoryContent searchParams={searchParams} />
    </Suspense>
  );
}

async function InventoryContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const { business, role } = await requireBusiness();

  if (!can(role, "inventory.view")) {
    return <AccessDenied />;
  }
  if (business.modules?.inventory === false) {
    return (
      <AccessDenied
        title="Inventory is switched off"
        description="The business owner can turn Inventory back on in Settings → Dashboard & modules."
      />
    );
  }

  const canEdit = can(role, "inventory.edit");
  const addHref = can(role, "keys.manage") && (await linkedStore(business.id)) ? ADD_LISTING : "/inventory/new";
  const canViewCost = can(role, "inventory.viewCost");

  const filter: FilterKey = FILTERS.some((f) => f.key === params.filter)
    ? (params.filter as FilterKey)
    : "all";
  const sort: SortKey = SORTS.some((s) => s.key === params.sort)
    ? (params.sort as SortKey)
    : "name";
  const q = (params.q ?? "").trim().slice(0, 80);

  const supabase = await createClient();

  const [productsResult, unitsResult, costsResult] = await Promise.all([
    supabase
      .from("products")
      .select(
        "id, name, sku, type, selling_price, track_stock, stock_qty, low_stock_threshold, is_active, unit_id, image_url, compare_at_price, source_key_id, source_name",
      )
      .eq("business_id", business.id)
      .order("name", { ascending: true })
      .limit(1000),
    supabase
      .from("units")
      .select("id, name")
      .eq("business_id", business.id)
      .order("name", { ascending: true }),
    canViewCost
      ? supabase.rpc("product_costs", { p_business_id: business.id })
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (productsResult.error) {
    return (
      <ErrorState
        title="Could not load your inventory"
        description={productsResult.error.message}
        action={
          <Button href="/inventory" variant="secondary">
            Try again
          </Button>
        }
      />
    );
  }

  const unitNames = new Map<string, string>();
  for (const unit of unitsResult.data ?? []) {
    unitNames.set(String(unit.id), String(unit.name));
  }

  const costMap = new Map<string, { cost_price: number; stock_value: number }>();
  if (canViewCost && Array.isArray(costsResult.data)) {
    for (const raw of costsResult.data as Array<Record<string, unknown>>) {
      costMap.set(String(raw.product_id), {
        cost_price: Number(raw.cost_price ?? 0),
        stock_value: Number(raw.stock_value ?? 0),
      });
    }
  }
  const costsAvailable = canViewCost && !costsResult.error;

  const allProducts: ProductRow[] = (productsResult.data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    sku: row.sku === null ? null : String(row.sku),
    type: String(row.type ?? "product"),
    selling_price: Number(row.selling_price ?? 0),
    track_stock: Boolean(row.track_stock),
    stock_qty: Number(row.stock_qty ?? 0),
    low_stock_threshold: Number(row.low_stock_threshold ?? 0),
    is_active: Boolean(row.is_active),
    unit_name: row.unit_id ? (unitNames.get(String(row.unit_id)) ?? null) : null,
    image_url: row.image_url ?? null,
    compare_at_price: row.compare_at_price === null ? null : Number(row.compare_at_price),
    from_shop: row.source_key_id ? String(row.source_name) : null,
  }));

  const activeProducts = allProducts.filter((p) => p.is_active);
  const isLow = (p: ProductRow) => p.track_stock && p.stock_qty <= p.low_stock_threshold;
  const isOut = (p: ProductRow) => p.track_stock && p.stock_qty <= 0;

  const term = q.toLowerCase();
  let rows = allProducts.filter((p) => {
    if (filter === "archived") {
      if (p.is_active) return false;
    } else {
      if (!p.is_active) return false;
    }
    if (filter === "low" && !isLow(p)) return false;
    if (filter === "out" && !isOut(p)) return false;
    if (filter === "services" && p.type !== "service") return false;
    if (term) {
      const haystack = `${p.name} ${p.sku ?? ""}`.toLowerCase();
      if (!haystack.includes(term)) return false;
    }
    return true;
  });

  rows = [...rows].sort((a, b) => {
    if (sort === "stock") {
      const aTracked = a.track_stock ? 0 : 1;
      const bTracked = b.track_stock ? 0 : 1;
      if (aTracked !== bTracked) return aTracked - bTracked;
      if (a.track_stock && a.stock_qty !== b.stock_qty) return a.stock_qty - b.stock_qty;
      return a.name.localeCompare(b.name);
    }
    if (sort === "value") {
      const av = costMap.get(a.id)?.stock_value ?? -1;
      const bv = costMap.get(b.id)?.stock_value ?? -1;
      if (av !== bv) return bv - av;
      return a.name.localeCompare(b.name);
    }
    return a.name.localeCompare(b.name);
  });

  const lowCount = activeProducts.filter(isLow).length;
  const outCount = activeProducts.filter(isOut).length;
  const totalStockValue = canViewCost
    ? activeProducts.reduce((sum, p) => sum + (costMap.get(p.id)?.stock_value ?? 0), 0)
    : 0;

  const filterLabel =
    filter === "low"
      ? "low stock"
      : filter === "out"
        ? "out of stock"
        : filter === "services"
          ? "services"
          : filter === "archived"
            ? "archived products"
            : "products";

  const hasFilters = filter !== "all" || q.length > 0 || sort !== "name";
  const currency = business.currency;

  return (
    <>
      <PageHeader
        title="Inventory"
        description="What you sell, what you paid for it and how much is left on the shelf."
        actions={
          canEdit ? (
            <Button href={addHref}>
              <Plus className="size-4" />
              Add product
            </Button>
          ) : undefined
        }
      />

      <div className="mb-5 space-y-2.5">
        <ChipRow label="Filter products">
          {FILTERS.map((option) => (
            <ChipLink
              key={option.key}
              href={currentHref(params, {
                filter: option.key === "all" ? undefined : option.key,
              })}
              active={filter === option.key}
            >
              {option.label}
            </ChipLink>
          ))}
        </ChipRow>

        <div className="flex flex-wrap items-center gap-2">
          <ChipRow label="Sort products">
            {SORTS.map((option) => (
              <ChipLink
                key={option.key}
                href={currentHref(params, {
                  sort: option.key === "name" ? undefined : option.key,
                })}
                active={sort === option.key}
              >
                {option.label}
              </ChipLink>
            ))}
          </ChipRow>

          <form
            action="/inventory"
            method="get"
            className="ml-auto flex min-w-0 flex-1 items-center gap-2 sm:flex-none"
          >
            {filter !== "all" && <input type="hidden" name="filter" value={filter} />}
            {sort !== "name" && <input type="hidden" name="sort" value={sort} />}
            <div className="relative min-w-0 flex-1 sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint"
                aria-hidden
              />
              <input
                type="search"
                name="q"
                defaultValue={q}
                placeholder="Product name or code"
                aria-label="Search inventory"
                className="h-10 w-full rounded-xl border border-border-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
              />
            </div>
            <Button type="submit" variant="secondary" size="sm">
              Search
            </Button>
            {hasFilters && (
              <Link
                href="/inventory"
                className="px-1 text-sm font-semibold text-accent-ink hover:underline"
              >
                Clear
              </Link>
            )}
          </form>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat
          label="Products shown"
          value={String(rows.length)}
          hint={
            filter === "archived"
              ? "Archived - hidden from the sale screen"
              : `${activeProducts.length} in your catalogue`
          }
          icon={<Package className="size-4" />}
        />
        <MiniStat
          label="Low stock"
          value={String(lowCount)}
          hint={lowCount > 0 ? "At or below your alert level" : "Everything is stocked up"}
          tone={lowCount > 0 ? "warning" : "positive"}
          icon={<Archive className="size-4" />}
        />
        <MiniStat
          label="Out of stock"
          value={String(outCount)}
          hint={outCount > 0 ? "Restock to keep selling" : "Nothing is finished"}
          tone={outCount > 0 ? "negative" : "positive"}
          icon={<PackagePlus className="size-4" />}
        />
        {canViewCost ? (
          <MiniStat
            label="Stock value at cost"
            value={costsAvailable ? formatMoney(totalStockValue, { currency }) : "—"}
            hint={
              costsAvailable
                ? "What your shelf is worth today"
                : "Run migration 0008 to see stock value"
            }
          />
        ) : (
          <MiniStat
            label="Services"
            value={String(activeProducts.filter((p) => p.type === "service").length)}
            hint="Not counted as stock"
            icon={<Wrench className="size-4" />}
          />
        )}
      </div>

      {rows.length === 0 ? (
        hasFilters ? (
          filter === "archived" && !q ? (
            <EmptyState
              icon={<Archive className="size-5" />}
              title="Nothing archived"
              description="When you archive a product it moves here. Past sales and receipts keep it, and you can restore it any time."
              action={
                <Button href="/inventory" variant="secondary">
                  Back to all products
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<Search className="size-5" />}
              title={`No ${filterLabel} found`}
              description={
                q
                  ? `Nothing matches “${q}”${filter !== "all" ? ` under ${filterLabel}` : ""}. Try a shorter search or another filter.`
                  : "Try another filter, or clear the filters to see your whole catalogue."
              }
              action={
                <Button href="/inventory" variant="secondary">
                  Clear filters
                </Button>
              }
            />
          )
        ) : (
          <EmptyState
            icon={<Package className="size-5" />}
            title="Add your first product"
            description="Add the things you sell once. Then recording a sale is just a tap, and stock counts down by itself."
            action={
              canEdit ? (
                <Button href={addHref}>
                  <Plus className="size-4" />
                  Add product
                </Button>
              ) : (
                <p className="text-sm text-muted">
                  Ask the business owner or a manager to add products to the catalogue.
                </p>
              )
            }
          />
        )
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <THead>
              <TH>Product</TH>
              <TH>Type</TH>
              <TH align="right">Selling price</TH>
              {canViewCost && <TH align="right">Cost price</TH>}
              {canViewCost && <TH align="right">Stock value</TH>}
              <TH>Stock</TH>
            </THead>
            <tbody>
              {rows.map((product) => {
                const low = isLow(product);
                const out = isOut(product);
                const cost = costMap.get(product.id);
                return (
                  <TRow key={product.id} href={`/inventory/${product.id}`}>
                    <TD label="Product">
                      <span className="flex items-center gap-3">
                        <ProductPhoto src={product.image_url} />
                        <span className="min-w-0">
                          <Link
                            href={`/inventory/${product.id}`}
                            className="font-semibold text-ink hover:text-accent-ink"
                          >
                            {product.name}
                          </Link>
                          {product.from_shop ? (
                            <span className="block text-xs text-muted">From {product.from_shop}</span>
                          ) : product.sku ? (
                            <span className="block text-xs text-muted">{product.sku}</span>
                          ) : null}
                        </span>
                      </span>
                    </TD>
                    <TD label="Type">
                      {product.type === "service" ? (
                        <Badge tone="accent">
                          <Wrench className="size-3" aria-hidden />
                          Service
                        </Badge>
                      ) : (
                        <Badge tone="neutral">Product</Badge>
                      )}
                    </TD>
                    <TD align="right" label="Selling price" className="tnum font-semibold">
                      {formatMoney(product.selling_price, { currency })}
                      {product.compare_at_price !== null && product.compare_at_price > product.selling_price && (
                        <s className="ml-1.5 text-xs font-normal text-muted">{formatMoney(product.compare_at_price, { currency })}</s>
                      )}
                    </TD>
                    {canViewCost && (
                      <TD align="right" label="Cost price" className="tnum text-muted">
                        {cost && product.from_shop && canEdit && cost.cost_price === 0 && product.type !== "service" ? (
                          <Link href={`/inventory/${product.id}/edit`} className="inline-flex min-h-11 items-center font-semibold text-accent-ink underline underline-offset-4">Add cost</Link>
                        ) : cost ? formatMoney(cost.cost_price, { currency }) : "—"}
                      </TD>
                    )}
                    {canViewCost && (
                      <TD align="right" label="Stock value" className="tnum text-muted">
                        {cost && product.track_stock
                          ? formatMoney(cost.stock_value, { currency })
                          : "—"}
                      </TD>
                    )}
                    <TD label="Stock">
                      {product.type === "service" || !product.track_stock ? (
                        <span className="text-sm text-muted">Not counted</span>
                      ) : (
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <span className="tnum text-sm font-semibold">
                            {formatQty(product.stock_qty)}
                            {product.unit_name ? ` ${product.unit_name}` : ""}
                          </span>
                          {out ? (
                            <Badge tone="negative">Out</Badge>
                          ) : low ? (
                            <Badge tone="warning">Low</Badge>
                          ) : null}
                        </span>
                      )}
                    </TD>
                  </TRow>
                );
              })}
            </tbody>
          </Table>
        </Card>
      )}

      {allProducts.length >= 1000 && (
        <p className="mt-3 text-center text-xs text-faint">
          Showing the first 1,000 products. Search by name or code to find a specific one.
        </p>
      )}
    </>
  );
}
