import { Suspense } from "react";
import { requireBusiness } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { allRows } from "@/lib/supabase/all-rows";
import { createClient } from "@/lib/supabase/server";
import { AccessDenied, BackLink } from "@/components/ui/access";
import { PageHeader, PageSkeleton } from "@/components/ui/states";
import {
  SaleEntry,
  type SaleCustomer,
  type SalePaymentMethod,
  type SaleProduct,
} from "@/components/sales/sale-entry";

export const metadata = { title: "New sale" };

export default function NewSalePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewSaleContent />
    </Suspense>
  );
}

const FALLBACK_METHODS: SalePaymentMethod[] = [
  { id: "cash", name: "Cash", kind: "cash" },
  { id: "transfer", name: "Transfer", kind: "transfer" },
  { id: "pos", name: "POS", kind: "pos" },
];

async function NewSaleContent() {
  const { business, role } = await requireBusiness();

  if (!can(role, "sales.create")) {
    return (
      <>
        <BackLink href="/sales">Sales</BackLink>
        <AccessDenied
          title="Only team members who record sales can open this page"
          description="Ask the business owner to give you the Sales staff or Manager role."
        />
      </>
    );
  }

  const supabase = await createClient();

  const [productsResult, methodsResult, customersResult] = await Promise.all([
    allRows(supabase
      .from("products")
      .select(
        "id, name, sku, selling_price, type, track_stock, stock_qty, unit_id, image_url, units(name)",
      )
      .eq("business_id", business.id)
      .eq("is_active", true)
      .order("name", { ascending: true })
      .order("id")),
    supabase
      .from("payment_methods")
      .select("id, name, kind")
      .eq("business_id", business.id)
      .eq("enabled", true)
      .neq("kind", "credit")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    allRows(supabase
      .from("customers")
      .select("id, name, phone")
      .eq("business_id", business.id)
      .order("name", { ascending: true })
      .order("id")),
  ]);

  if (productsResult.error) {
    return (
      <>
        <BackLink href="/sales">Sales</BackLink>
        <PageHeader title="Record a sale" />
        <div className="rounded-2xl border border-negative/25 bg-negative-soft px-5 py-6">
          <h2 className="font-semibold text-negative">Could not load your products</h2>
          <p className="mt-1.5 text-sm text-negative/80">{productsResult.error.message}</p>
        </div>
      </>
    );
  }

  const products: SaleProduct[] = (productsResult.data ?? []).map((row) => {
    const unit = row.units as { name?: string } | { name?: string }[] | null;
    const unitName = Array.isArray(unit) ? (unit[0]?.name ?? null) : (unit?.name ?? null);
    return {
      id: String(row.id),
      name: String(row.name),
      sku: row.sku === null ? null : String(row.sku),
      selling_price: Number(row.selling_price ?? 0),
      type: String(row.type ?? "product"),
      track_stock: Boolean(row.track_stock),
      stock_qty: Number(row.stock_qty ?? 0),
      unit_name: unitName,
      image_url: row.image_url ?? null,
    };
  });

  const dbMethods: SalePaymentMethod[] = (methodsResult.data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    kind: String(row.kind ?? "cash"),
  }));
  const methods = dbMethods.length > 0 ? dbMethods : FALLBACK_METHODS;

  const customers: SaleCustomer[] = (customersResult.data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    phone: row.phone === null ? null : String(row.phone),
  }));

  return (
    <>
      <BackLink href="/sales">Sales</BackLink>
      <PageHeader
        title="Record a sale"
        description="Tap what was sold, take the money and save. It takes seconds."
      />
      <SaleEntry
        products={products}
        methods={methods}
        customers={customers}
        taxRate={Number(business.tax_rate) || 0}
        currency={business.currency}
        symbol={business.currency_symbol ?? null}
        canDiscount={can(role, "sales.discount")}
        businessName={business.name}
      />
    </>
  );
}
