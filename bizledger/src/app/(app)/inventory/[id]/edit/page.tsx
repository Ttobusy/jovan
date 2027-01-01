import { Package } from "lucide-react";
import { Suspense } from "react";
import { requireBusiness } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { AccessDenied, BackLink } from "@/components/ui/access";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, PageHeader, PageSkeleton } from "@/components/ui/states";
import {
  ProductForm,
  type InventoryOption,
  type ProductFormValues,
} from "@/components/inventory/product-form";

export const metadata = { title: "Edit product" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditProductContent params={params} />
    </Suspense>
  );
}

async function EditProductContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { business, role } = await requireBusiness();

  if (!can(role, "inventory.edit")) {
    return (
      <>
        <BackLink href={`/inventory/${id}`}>Product</BackLink>
        <AccessDenied
          title="Only managers and the owner can edit products"
          description="Ask the business owner or a manager to change this product."
        />
      </>
    );
  }

  if (!UUID_RE.test(id)) {
    return (
      <EmptyState
        icon={<Package className="size-5" />}
        title="Product not found"
        description="That product link does not look right."
        action={<Button href="/inventory">All inventory</Button>}
      />
    );
  }

  const supabase = await createClient();
  const canViewCost = can(role, "inventory.viewCost");

  const [productResult, categoriesResult, unitsResult, costsResult] = await Promise.all([
    supabase
      .from("products")
      .select(
        "id, name, sku, type, category_id, unit_id, selling_price, track_stock, stock_qty, low_stock_threshold, source_key_id, source_name",
      )
      .eq("id", id)
      .eq("business_id", business.id)
      .maybeSingle(),
    supabase
      .from("categories")
      .select("id, name")
      .eq("business_id", business.id)
      .eq("archived", false)
      .order("name", { ascending: true }),
    supabase
      .from("units")
      .select("id, name")
      .eq("business_id", business.id)
      .order("name", { ascending: true }),
    canViewCost
      ? supabase.rpc("product_costs", { p_business_id: business.id })
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (productResult.error) {
    return (
      <>
        <BackLink href="/inventory">Inventory</BackLink>
        <PageHeader title="Edit product" />
        <ErrorState
          title="Could not load this product"
          description={productResult.error.message}
        />
      </>
    );
  }

  if (!productResult.data) {
    return (
      <EmptyState
        title="Product not found"
        description="It may belong to another business, or the link is out of date."
        action={<Button href="/inventory">All inventory</Button>}
      />
    );
  }

  const row = productResult.data;
  let costPrice: number | null = null;
  if (canViewCost && Array.isArray(costsResult.data)) {
    const match = (costsResult.data as Array<Record<string, unknown>>).find(
      (item) => String(item.product_id) === id,
    );
    if (match) costPrice = Number(match.cost_price ?? 0);
  }

  const product: ProductFormValues = {
    id: String(row.id),
    name: String(row.name),
    sku: row.sku === null ? null : String(row.sku),
    type: row.type === "service" ? "service" : "product",
    category_id: row.category_id === null ? null : String(row.category_id),
    unit_id: row.unit_id === null ? null : String(row.unit_id),
    selling_price: Number(row.selling_price ?? 0),
    cost_price: costPrice,
    track_stock: Boolean(row.track_stock),
    stock_qty: Number(row.stock_qty ?? 0),
    low_stock_threshold: Number(row.low_stock_threshold ?? 0),
    from_shop: row.source_key_id ? String(row.source_name) : null,
  };

  const categories: InventoryOption[] = (categoriesResult.data ?? []).map((item) => ({
    id: String(item.id),
    name: String(item.name),
  }));
  const units: InventoryOption[] = (unitsResult.data ?? []).map((item) => ({
    id: String(item.id),
    name: String(item.name),
  }));

  return (
    <>
      <BackLink href={`/inventory/${id}`}>{product.name}</BackLink>
      <PageHeader
        title="Edit product"
        description={product.from_shop ? `Set what this product costs you, so profit comes out right. Everything customers see is changed on ${product.from_shop}.` : "Change the name, price, category or alert level. To change stock, use Restock or Adjust stock so every change is logged."}
      />
      <ProductForm
        mode="edit"
        product={product}
        categories={categories}
        units={units}
        canViewCost={canViewCost}
        symbol={business.currency_symbol ?? null}
      />
    </>
  );
}
