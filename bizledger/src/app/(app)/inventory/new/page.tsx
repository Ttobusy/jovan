import { Suspense } from "react";
import { requireBusiness } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { AccessDenied, BackLink } from "@/components/ui/access";
import { ErrorState, PageHeader, PageSkeleton } from "@/components/ui/states";
import {
  ProductForm,
  type InventoryOption,
} from "@/components/inventory/product-form";

export const metadata = { title: "Add product" };

export default function NewProductPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewProductContent />
    </Suspense>
  );
}

async function NewProductContent() {
  const { business, role } = await requireBusiness();

  if (!can(role, "inventory.edit")) {
    return (
      <>
        <BackLink href="/inventory">Inventory</BackLink>
        <AccessDenied
          title="Only managers and the owner can add products"
          description="Ask the business owner or a manager to add products to the catalogue. You can still record sales from what is already there."
        />
      </>
    );
  }

  const supabase = await createClient();
  const [categoriesResult, unitsResult] = await Promise.all([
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
  ]);

  if (categoriesResult.error) {
    return (
      <>
        <BackLink href="/inventory">Inventory</BackLink>
        <PageHeader title="Add a product" />
        <ErrorState
          title="Could not load your categories"
          description={categoriesResult.error.message}
        />
      </>
    );
  }

  const categories: InventoryOption[] = (categoriesResult.data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
  }));
  const units: InventoryOption[] = (unitsResult.data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
  }));

  return (
    <>
      <BackLink href="/inventory">Inventory</BackLink>
      <PageHeader
        title="Add a product"
        description="Add something you sell once. From then on it is one tap on the sale screen and stock keeps itself."
      />
      <ProductForm
        mode="create"
        categories={categories}
        units={units}
        canViewCost={can(role, "inventory.viewCost")}
        symbol={business.currency_symbol ?? null}
      />
    </>
  );
}
