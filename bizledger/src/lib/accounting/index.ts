import { percentOf, round2, sumMoney } from "./money";

export * from "./money";

/**
 * The accounting engine.
 *
 * These are the single source of truth for every profit figure shown in the
 * app. They are pure functions so they can be unit tested exhaustively, and
 * they mirror the SQL in `supabase/migrations/0005_transactions.sql` /
 * `0006_reports.sql` exactly.
 *
 * RULES ENFORCED HERE
 *  1. Gross profit  = net sales - cost of goods sold, using the cost
 *     snapshotted on the line at the time of sale (never today's cost).
 *  2. Net profit    = gross profit - operating expenses.
 *  3. Credit sales count as sales, but not as cash until they are paid.
 *  4. Buying stock is a cash outflow, never an expense.
 *  5. Debt repayments are neither sales nor expenses.
 */

export interface SaleLineInput {
  /** Quantity sold. */
  qty: number;
  /** Selling price per unit, before discount. */
  unitPrice: number;
  /** Discount per unit (not per line). */
  unitDiscount?: number;
  /** Cost per unit AT THE MOMENT OF SALE. Omitted for services. */
  unitCost?: number;
}

export interface SaleTotals {
  /** Sum of qty x unitPrice, before any discount. */
  subtotal: number;
  /** Sum of all discounts (line level + order level). */
  discountTotal: number;
  /** subtotal - discountTotal: the revenue that counts as a sale. */
  revenue: number;
  /** Tax charged on top of the discounted revenue. */
  taxAmount: number;
  /** What the customer pays: revenue + tax. */
  total: number;
  /** Cost of goods sold, using the snapshot cost. */
  costTotal: number;
  /** revenue - costTotal. */
  grossProfit: number;
}

export interface SaleTotalsInput {
  lines: SaleLineInput[];
  /** Flat discount off the whole sale. */
  orderDiscount?: number;
  /** Business tax rate in percent, e.g. 7.5 */
  taxRate?: number;
}

/** One line of a sale: totals before order-level discount and tax. */
export function computeLine(line: SaleLineInput) {
  const qty = line.qty;
  const unitPrice = line.unitPrice ?? 0;
  const unitDiscount = line.unitDiscount ?? 0;
  const unitCost = line.unitCost ?? 0;

  const lineSubtotal = round2(qty * unitPrice);
  const lineDiscount = round2(qty * unitDiscount);
  const lineTotal = round2(lineSubtotal - lineDiscount);
  const lineCost = round2(qty * unitCost);

  return { lineSubtotal, lineDiscount, lineTotal, lineCost };
}

/**
 * Full sale totals. This is what the "record sale" screen shows before the
 * user taps Save, and what the server recomputes before storing.
 */
export function computeSaleTotals(input: SaleTotalsInput): SaleTotals {
  const lines = input.lines ?? [];
  const orderDiscount = round2(input.orderDiscount ?? 0);
  const taxRate = input.taxRate ?? 0;

  if (lines.length === 0) {
    return { subtotal: 0, discountTotal: 0, revenue: 0, taxAmount: 0, total: 0, costTotal: 0, grossProfit: 0 };
  }

  let subtotal = 0;
  let lineDiscounts = 0;
  let costTotal = 0;

  for (const line of lines) {
    const { lineSubtotal, lineDiscount, lineCost } = computeLine(line);
    subtotal = round2(subtotal + lineSubtotal);
    lineDiscounts = round2(lineDiscounts + lineDiscount);
    costTotal = round2(costTotal + lineCost);
  }

  const discountTotal = round2(lineDiscounts + orderDiscount);
  const revenue = round2(subtotal - discountTotal);

  if (revenue < 0) {
    throw new Error("Discount cannot exceed the sale amount");
  }

  const taxAmount = round2(percentOf(revenue, taxRate));
  const total = round2(revenue + taxAmount);
  const grossProfit = round2(revenue - costTotal);

  return { subtotal, discountTotal, revenue, taxAmount, total, costTotal, grossProfit };
}

/** Gross profit = net sales - cost of goods sold. */
export function grossProfit(revenue: number, costOfGoodsSold: number): number {
  return round2(revenue - costOfGoodsSold);
}

/** Net profit = gross profit - operating expenses. Stock purchases excluded. */
export function netProfit(gross: number, operatingExpenses: number): number {
  return round2(gross - operatingExpenses);
}

/** A sale's cash state given what has actually been paid. */
export function paymentStatus(total: number, amountPaid: number): "paid" | "partial" | "unpaid" {
  if (total <= 0 || amountPaid >= total) return "paid";
  if (amountPaid > 0) return "partial";
  return "unpaid";
}

/** Remaining balance on a sale or a debt. */
export function balanceOf(originalAmount: number, amountPaid: number): number {
  return round2(Math.max(0, originalAmount - amountPaid));
}

/**
 * Cash received in a period: money that actually landed.
 * A credit sale contributes nothing until a payment is recorded against it.
 */
export function cashReceived(payments: Array<{ direction: "in" | "out"; amount: number; voided?: boolean }>): number {
  return round2(
    payments.filter((p) => p.direction === "in" && !p.voided).reduce((sum, p) => sum + p.amount, 0),
  );
}

export interface LedgerPeriod {
  revenue: number;
  costOfGoodsSold: number;
  operatingExpenses: number;
}

/**
 * The P&L for one period.
 * Buying stock never appears here - only the cost of items actually sold.
 */
export function profitAndLoss(period: LedgerPeriod) {
  const gross = grossProfit(period.revenue, period.costOfGoodsSold);
  const net = netProfit(gross, period.operatingExpenses);
  const margin = period.revenue > 0 ? round2((gross / period.revenue) * 100) : 0;
  const netMargin = period.revenue > 0 ? round2((net / period.revenue) * 100) : 0;
  return {
    revenue: round2(period.revenue),
    costOfGoodsSold: round2(period.costOfGoodsSold),
    grossProfit: gross,
    operatingExpenses: round2(period.operatingExpenses),
    netProfit: net,
    grossMarginPercent: margin,
    netMarginPercent: netMargin,
  };
}

/**
 * Cash flow statement for one period, built from recorded payments.
 * Stock purchases and debt repayments are cash out but never expenses.
 */
export function cashFlow(
  payments: Array<{
    direction: "in" | "out";
    amount: number;
    source?: "sale" | "part_payment" | "debt" | "purchase";
    voided?: boolean;
  }>,
) {
  const live = payments.filter((p) => !p.voided);
  // Part payments are sale income, not debt repayments.
  const kind = (p: (typeof live)[number]) => (p.source === "part_payment" ? "sale" : p.source);
  const moneyIn = sumMoney(...live.filter((p) => p.direction === "in").map((p) => p.amount));
  const moneyOut = sumMoney(...live.filter((p) => p.direction === "out").map((p) => p.amount));
  const fromSales = sumMoney(
    ...live.filter((p) => p.direction === "in" && kind(p) === "sale").map((p) => p.amount),
  );
  const fromDebtRepayments = sumMoney(
    ...live.filter((p) => p.direction === "in" && kind(p) === "debt").map((p) => p.amount),
  );
  const onStock = sumMoney(
    ...live.filter((p) => p.direction === "out" && kind(p) === "purchase").map((p) => p.amount),
  );
  const toSuppliers = sumMoney(
    ...live.filter((p) => p.direction === "out" && kind(p) === "debt").map((p) => p.amount),
  );

  return {
    moneyIn,
    moneyOut,
    net: round2(moneyIn - moneyOut),
    fromSales,
    fromDebtRepayments,
    onStock,
    toSuppliers,
  };
}

/** Stock remaining after a sale. Throws rather than going negative. */
export function stockAfterSale(stockQty: number, soldQty: number): number {
  const next = round2(stockQty - soldQty);
  if (next < 0) throw new Error(`Not enough stock (have ${stockQty}, need ${soldQty})`);
  return next;
}

/** Weighted-average cost after a restock, matching the SQL in `restock()`. */
export function weightedAverageCost(
  existingQty: number,
  existingCost: number,
  addedQty: number,
  addedCost: number,
): number {
  const totalQty = round2(existingQty + addedQty);
  if (totalQty <= 0) return round2(addedCost);
  return round2((existingQty * existingCost + addedQty * addedCost) / totalQty);
}

export function isLowStock(stockQty: number, threshold: number): boolean {
  return stockQty <= threshold;
}
