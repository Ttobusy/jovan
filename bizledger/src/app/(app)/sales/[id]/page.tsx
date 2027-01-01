import {
  Ban,
  CheckCircle2,
  MessageCircle,
  Receipt,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { requireBusiness } from "@/lib/auth";
import { cn } from "@/lib/cn";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  formatQty,
  whatsappLink,
} from "@/lib/format";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { AccessDenied, BackLink } from "@/components/ui/access";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardPad } from "@/components/ui/card";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/ui/states";
import { PrintButton, ReceiptActions, type ReceiptMethod } from "@/components/sales/receipt-actions";

export const metadata = { title: "Receipt" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FALLBACK_METHODS: ReceiptMethod[] = [
  { id: "cash", name: "Cash", kind: "cash" },
  { id: "transfer", name: "Transfer", kind: "transfer" },
  { id: "pos", name: "POS", kind: "pos" },
];

interface ReceiptItem {
  id: string;
  name: string;
  sku: string | null;
  qty: number;
  unit_price: number;
  unit_discount: number;
  line_total: number;
}

interface ReceiptPayment {
  id: string;
  amount: number;
  paid_at: string;
  method_name: string;
  method_kind: string;
  payment_kind: string | null;
  note: string | null;
  voided_at: string | null;
}

export default function SalePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SaleReceipt params={params} />
    </Suspense>
  );
}

async function SaleReceipt({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { business, role } = await requireBusiness();

  if (!can(role, "sales.view")) {
    return <AccessDenied />;
  }

  if (!UUID_RE.test(id)) {
    return (
      <EmptyState
        icon={<Receipt className="size-5" />}
        title="Receipt not found"
        description="That receipt link does not look right. Head back to your sales list."
        action={<Button href="/sales">All sales</Button>}
      />
    );
  }

  const supabase = await createClient();
  const canViewCost = can(role, "sales.viewCost");
  const baseCols =
    "id, invoice_no, customer_id, customer_name, sold_by, sold_at, subtotal, discount_total, tax_amount, total, amount_paid, payment_status, status, method_name, method_kind, is_credit, notes, voided_at, void_reason";

  const { data: saleData, error } = await supabase
    .from("sales")
    .select(baseCols)
    .eq("id", id)
    .eq("business_id", business.id)
    .maybeSingle();

  if (error) {
    return (
      <ErrorState
        title="Could not load this receipt"
        description={error.message}
        action={
          <Button href="/sales" variant="secondary">
            Back to sales
          </Button>
        }
      />
    );
  }

  if (!saleData) {
    return (
      <EmptyState
        icon={<Receipt className="size-5" />}
        title="Receipt not found"
        description="It may belong to another business, or the link is out of date."
        action={<Button href="/sales">All sales</Button>}
      />
    );
  }

  const sale = saleData as Record<string, unknown>;
  const saleId = String(sale.id);
  const invoiceNo = String(sale.invoice_no ?? "");
  const status = String(sale.status ?? "completed");
  const paymentStatus = String(sale.payment_status ?? "unpaid");
  const isVoid = status === "void";
  const total = Number(sale.total ?? 0);
  const amountPaid = Number(sale.amount_paid ?? 0);
  const subtotal = Number(sale.subtotal ?? 0);
  const discountTotal = Number(sale.discount_total ?? 0);
  const taxAmount = Number(sale.tax_amount ?? 0);
  const balance = Math.max(0, Math.round((total - amountPaid) * 100) / 100);
  const soldAt = String(sale.sold_at ?? "");
  const customerId = sale.customer_id ? String(sale.customer_id) : null;
  const soldBy = sale.sold_by ? String(sale.sold_by) : null;
  const notes = sale.notes ? String(sale.notes) : null;
  const voidReason = sale.void_reason ? String(sale.void_reason) : null;
  const voidedAt = sale.voided_at ? String(sale.voided_at) : null;

  const [itemsResult, paymentsResult, customerResult, sellerResult, methodsResult, costResult] =
    await Promise.all([
      supabase
        .from("sale_items")
        .select("id, name, sku, qty, unit_price, unit_discount, line_total")
        .eq("sale_id", saleId)
        .eq("business_id", business.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("payments")
        .select("id, amount, paid_at, method_name, method_kind, payment_kind, note, voided_at")
        .eq("sale_id", saleId)
        .eq("business_id", business.id)
        .order("paid_at", { ascending: true }),
      customerId
        ? supabase
            .from("customers")
            .select("name, phone")
            .eq("id", customerId)
            .eq("business_id", business.id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      soldBy
        ? supabase.from("profiles").select("full_name, email").eq("id", soldBy).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from("payment_methods")
        .select("id, name, kind")
        .eq("business_id", business.id)
        .eq("enabled", true)
        .neq("kind", "credit")
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
      canViewCost
        ? supabase
            .from("sales")
            .select("cost_total")
            .eq("id", saleId)
            .eq("business_id", business.id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

  const items: ReceiptItem[] = (itemsResult.data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    sku: row.sku === null ? null : String(row.sku),
    qty: Number(row.qty ?? 0),
    unit_price: Number(row.unit_price ?? 0),
    unit_discount: Number(row.unit_discount ?? 0),
    line_total: Number(row.line_total ?? 0),
  }));

  const payments: ReceiptPayment[] = (paymentsResult.data ?? []).map((row) => ({
    id: String(row.id),
    amount: Number(row.amount ?? 0),
    paid_at: String(row.paid_at ?? ""),
    method_name: String(row.method_name ?? "Cash"),
    method_kind: String(row.method_kind ?? "cash"),
    payment_kind: row.payment_kind === null ? null : String(row.payment_kind),
    note: row.note === null ? null : String(row.note),
    voided_at: row.voided_at === null ? null : String(row.voided_at),
  }));
  const livePayments = payments.filter((p) => !p.voided_at);

  const customerName = sale.customer_name
    ? String(sale.customer_name)
    : customerResult.data?.name
      ? String(customerResult.data.name)
      : "Walk-in customer";
  const customerPhone = customerResult.data?.phone ? String(customerResult.data.phone) : null;
  const sellerName = sellerResult.data
    ? (sellerResult.data.full_name ?? sellerResult.data.email ?? null)
    : null;

  const methods: ReceiptMethod[] =
    (methodsResult.data ?? []).length > 0
      ? (methodsResult.data ?? []).map((row) => ({
          id: String(row.id),
          name: String(row.name),
          kind: String(row.kind ?? "cash"),
        }))
      : FALLBACK_METHODS;

  const currency = business.currency;
  const symbol = business.currency_symbol ?? null;
  const money = (value: number) => formatMoney(value, { currency, symbol });

  const brandColor = /^#[0-9a-fA-F]{6}$/.test(business.brand_color ?? "")
    ? business.brand_color
    : "#0B2545";
  const logoUrl =
    business.logo_url && /^https?:\/\//i.test(business.logo_url) ? business.logo_url : null;

  // WhatsApp message: plain text a customer can read on any phone.
  const messageLines: string[] = [
    `Hello ${customerName === "Walk-in customer" ? "" : customerName},`.replace(" ,", ","),
    "",
    `Receipt ${invoiceNo} from ${business.name}`,
    formatDate(soldAt),
    "",
    ...items.map(
      (item) =>
        `${formatQty(item.qty)} x ${item.name} - ${money(item.line_total)}`,
    ),
    "",
    `Total: ${money(total)}`,
    ...(amountPaid > 0 ? [`Paid: ${money(amountPaid)}`] : []),
    balance > 0.005 ? `Balance due: ${money(balance)}` : "Paid in full. Thank you!",
  ];
  if (business.receipt_footer) messageLines.push("", business.receipt_footer);
  const waHref = whatsappLink(customerPhone, messageLines.join("\n"));

  const canPay = can(role, "sales.create");
  const canVoid = can(role, "sales.void");
  const costTotal =
    canViewCost && costResult.data && costResult.data.cost_total !== null
      ? Number(costResult.data.cost_total)
      : null;
  const grossProfit = costTotal !== null ? Math.round((subtotal - discountTotal - costTotal) * 100) / 100 : null;

  return (
    <>
      <div className="no-print">
        <BackLink href="/sales">All sales</BackLink>
      </div>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h1 className="page-title">Receipt {invoiceNo}</h1>
          <p className="mt-1 text-sm text-muted">
            {formatDateTime(soldAt)} · {customerName}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PrintButton />
          <Button href={waHref} target="_blank" rel="noopener noreferrer" variant="secondary">
            <MessageCircle className="size-4" />
            Share on WhatsApp
          </Button>
          <ReceiptActions
            saleId={saleId}
            balance={balance}
            total={total}
            amountPaid={amountPaid}
            currency={currency}
            symbol={symbol}
            methods={methods}
            canPay={canPay}
            canVoid={canVoid}
            isVoid={isVoid}
          />
        </div>
      </div>

      {isVoid && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-negative/25 bg-negative-soft px-4 py-3.5 text-sm text-negative no-print" role="status">
          <Ban className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="font-semibold">This sale was voided{voidedAt ? ` on ${formatDate(voidedAt)}` : ""}.</p>
            <p className="mt-0.5 text-negative/80">
              {voidReason ? `Reason: ${voidReason}. ` : ""}
              It stays on file for your records but no longer counts in sales, stock or profit.
            </p>
          </div>
        </div>
      )}

      <Card className={cn("mx-auto max-w-3xl overflow-hidden", isVoid && "opacity-90")}>
        {/* Brand bar */}
        <div className="h-1.5 w-full" style={{ backgroundColor: brandColor }} aria-hidden />

        <div className="p-5 sm:p-8">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logoUrl}
                  alt={`${business.name} logo`}
                  className="size-14 shrink-0 rounded-xl border border-border object-contain bg-white p-1"
                />
              ) : (
                <span
                  className="flex size-14 shrink-0 items-center justify-center rounded-xl text-lg font-bold text-white"
                  style={{ backgroundColor: brandColor }}
                  aria-hidden
                >
                  {business.name.slice(0, 2).toUpperCase()}
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate text-lg font-bold tracking-tight sm:text-xl">{business.name}</p>
                <p className="text-sm text-muted">Sales receipt</p>
              </div>
            </div>

            <div className="text-left sm:text-right">
              <p className="text-xs font-semibold uppercase tracking-wide text-faint">Receipt no.</p>
              <p className="tnum text-lg font-bold">{invoiceNo}</p>
              <p className="mt-0.5 text-sm text-muted">{formatDate(soldAt)}</p>
              <div className="mt-1.5 sm:flex sm:justify-end">
                {isVoid ? <Badge tone="negative">Void</Badge> : <StatusBadge status={paymentStatus} />}
              </div>
            </div>
          </div>

          {/* Meta */}
          <div className="mt-6 grid gap-3 rounded-2xl bg-surface-2 p-4 sm:grid-cols-2">
            <div className="flex items-start gap-2.5">
              <UserRound className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-faint">Customer</p>
                <p className="truncate text-sm font-semibold">{customerName}</p>
                {customerPhone && <p className="text-xs text-muted">{customerPhone}</p>}
              </div>
            </div>
            <div className="sm:text-right">
              <p className="text-xs font-semibold uppercase tracking-wide text-faint">Served by</p>
              <p className="truncate text-sm font-semibold">{sellerName ?? "—"}</p>
              <p className="text-xs text-muted">{formatDateTime(soldAt)}</p>
            </div>
          </div>

          {/* Items */}
          <div className="mt-6">
            <div className="hidden border-b border-border pb-2 text-xs font-semibold uppercase tracking-wide text-faint sm:grid sm:grid-cols-[1fr_72px_110px_110px] sm:gap-3">
              <span>Item</span>
              <span className="text-center">Qty</span>
              <span className="text-right">Price</span>
              <span className="text-right">Total</span>
            </div>
            <ul className="divide-y divide-border">
              {items.length === 0 && (
                <li className="py-4 text-sm text-muted">No line items were saved on this sale.</li>
              )}
              {items.map((item) => (
                <li
                  key={item.id}
                  className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 py-3 sm:grid-cols-[1fr_72px_110px_110px] sm:items-center"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold leading-snug">{item.name}</p>
                    <p className="text-xs text-muted">
                      {item.sku ? `${item.sku} · ` : ""}
                      {formatQty(item.qty)} × {money(item.unit_price)}
                      {item.unit_discount > 0 ? ` · ${money(item.unit_discount)} off each` : ""}
                    </p>
                  </div>
                  <span className="tnum text-right text-sm font-semibold sm:hidden">
                    {money(item.line_total)}
                  </span>
                  <span className="tnum hidden text-center text-sm sm:block">
                    {formatQty(item.qty)}
                  </span>
                  <span className="tnum hidden text-right text-sm sm:block">
                    {money(item.unit_price)}
                  </span>
                  <span className="tnum hidden text-right text-sm font-semibold sm:block">
                    {money(item.line_total)}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* Totals + payments */}
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div className="order-2 space-y-3 sm:order-1">
              {notes && (
                <div className="rounded-xl border border-border px-3.5 py-3 text-sm">
                  <p className="text-xs font-semibold uppercase tracking-wide text-faint">Note</p>
                  <p className="mt-0.5 text-muted">{notes}</p>
                </div>
              )}

              {livePayments.length > 0 && (
                <div>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-faint">
                    Payments received
                  </p>
                  <ul className="space-y-1.5">
                    {livePayments.map((payment) => (
                      <li
                        key={payment.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-surface-2 px-3 py-2 text-sm"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-medium">
                            {payment.method_name}
                            {payment.payment_kind === "part_payment" || payment.payment_kind === "debt_repayment"
                              ? " (balance)"
                              : ""}
                          </span>
                          <span className="block text-xs text-muted">
                            {formatDateTime(payment.paid_at)}
                          </span>
                        </span>
                        <span className="tnum shrink-0 font-semibold">{money(payment.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {costTotal !== null && grossProfit !== null && (
                <div className="rounded-xl border border-border px-3.5 py-3 text-sm no-print">
                  <p className="text-xs font-semibold uppercase tracking-wide text-faint">
                    For managers only - not printed
                  </p>
                  <div className="mt-1.5 flex items-center justify-between gap-3">
                    <span className="text-muted">Cost of goods</span>
                    <span className="tnum font-semibold">{money(costTotal)}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-3">
                    <span className="text-muted">Gross profit</span>
                    <span
                      className={cn(
                        "tnum font-semibold",
                        grossProfit >= 0 ? "text-positive" : "text-negative",
                      )}
                    >
                      {money(grossProfit)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="order-1 sm:order-2">
              <dl className="space-y-2 rounded-2xl bg-surface-2 p-4 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Subtotal</dt>
                  <dd className="tnum font-medium">{money(subtotal)}</dd>
                </div>
                {discountTotal > 0 && (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">Discount</dt>
                    <dd className="tnum font-medium text-positive">− {money(discountTotal)}</dd>
                  </div>
                )}
                {taxAmount > 0 && (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">Tax</dt>
                    <dd className="tnum font-medium">{money(taxAmount)}</dd>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 border-t border-border pt-2.5">
                  <dt className="text-base font-bold">Total</dt>
                  <dd className="tnum text-xl font-bold">{money(total)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Amount paid</dt>
                  <dd className="tnum font-semibold text-positive">{money(amountPaid)}</dd>
                </div>
                <div
                  className={cn(
                    "flex items-center justify-between gap-3 border-t border-border pt-2.5",
                    balance > 0.005 && !isVoid && "text-warning",
                  )}
                >
                  <dt className="font-semibold">{balance > 0.005 ? "Balance due" : "Balance"}</dt>
                  <dd className="tnum text-base font-bold">
                    {isVoid ? "—" : balance > 0.005 ? money(balance) : money(0)}
                  </dd>
                </div>
              </dl>

              {!isVoid && balance <= 0.005 && (
                <p className="mt-3 flex items-center justify-center gap-1.5 text-sm font-semibold text-positive">
                  <CheckCircle2 className="size-4" aria-hidden />
                  Paid in full
                </p>
              )}
              {isVoid && (
                <p className="mt-3 flex items-center justify-center gap-1.5 text-sm font-semibold text-negative">
                  <Ban className="size-4" aria-hidden />
                  Voided - not counted in sales
                </p>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="mt-8 border-t border-border pt-5 text-center">
            {business.receipt_footer ? (
              <p className="whitespace-pre-line text-sm font-medium text-muted">
                {business.receipt_footer}
              </p>
            ) : (
              <p className="text-sm text-muted">Thank you for your business.</p>
            )}
            <p className="mt-2 text-[11px] text-faint">
              {business.name} · Receipt {invoiceNo}
            </p>
          </div>
        </div>
      </Card>

      {isVoid && (
        <div className="mx-auto mt-4 max-w-3xl text-center text-xs text-faint no-print">
          Looking for the receipt? Voided sales stay on file.{" "}
          <Link href="/sales?status=void" className="font-semibold text-accent-ink hover:underline">
            See all voided sales
          </Link>
        </div>
      )}
    </>
  );
}
