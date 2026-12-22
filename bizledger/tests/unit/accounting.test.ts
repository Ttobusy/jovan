import { describe, expect, it } from "vitest";
import {
  balanceOf,
  cashFlow,
  cashReceived,
  computeLine,
  computeSaleTotals,
  grossProfit,
  isLowStock,
  netProfit,
  paymentStatus,
  percentChange,
  profitAndLoss,
  round2,
  stockAfterSale,
  weightedAverageCost,
} from "@/lib/accounting";

describe("money rounding", () => {
  it("rounds to two decimals without floating point drift", () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(1.005)).toBe(1.01);
    expect(round2(1234567.891)).toBe(1234567.89);
  });

  it("computes percentage change", () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(50, 100)).toBe(-50);
    expect(percentChange(0, 0)).toBe(0);
    expect(percentChange(100, 0)).toBeNull();
  });
});

describe("sale lines", () => {
  it("multiplies quantity by price and per-unit discount", () => {
    const line = computeLine({ qty: 3, unitPrice: 500, unitDiscount: 50, unitCost: 300 });
    expect(line.lineSubtotal).toBe(1500);
    expect(line.lineDiscount).toBe(150);
    expect(line.lineTotal).toBe(1350);
    expect(line.lineCost).toBe(900);
  });

  it("handles fractional quantities", () => {
    const line = computeLine({ qty: 2.5, unitPrice: 199.99, unitCost: 100 });
    // 2.5 x 199.99 = 499.975, rounded once to money precision
    expect(line.lineSubtotal).toBe(499.98);
    expect(line.lineCost).toBe(250);

    const round = computeLine({ qty: 2.5, unitPrice: 200 });
    expect(round.lineSubtotal).toBe(500);
  });
});

describe("sale totals", () => {
  it("adds up subtotal, discounts, tax and total", () => {
    const totals = computeSaleTotals({
      lines: [
        { qty: 2, unitPrice: 500, unitCost: 300 },
        { qty: 1, unitPrice: 200, unitCost: 120 },
      ],
      orderDiscount: 100,
      taxRate: 7.5,
    });

    expect(totals.subtotal).toBe(1200);
    expect(totals.discountTotal).toBe(100);
    expect(totals.revenue).toBe(1100);
    expect(totals.taxAmount).toBe(82.5);
    expect(totals.total).toBe(1182.5);
    expect(totals.costTotal).toBe(720);
    expect(totals.grossProfit).toBe(380);
  });

  it("returns zeros for an empty sale", () => {
    const totals = computeSaleTotals({ lines: [] });
    expect(totals).toEqual({ subtotal: 0, discountTotal: 0, revenue: 0, taxAmount: 0, total: 0, costTotal: 0, grossProfit: 0 });
  });

  it("rejects a discount bigger than the sale", () => {
    expect(() =>
      computeSaleTotals({ lines: [{ qty: 1, unitPrice: 100 }], orderDiscount: 500 }),
    ).toThrow(/discount/i);
  });

  it("does not charge tax on a zero-revenue sale", () => {
    const totals = computeSaleTotals({ lines: [{ qty: 1, unitPrice: 100, unitDiscount: 100 }], taxRate: 7.5 });
    expect(totals.revenue).toBe(0);
    expect(totals.taxAmount).toBe(0);
    expect(totals.total).toBe(0);
  });
});

describe("profit rules", () => {
  it("gross profit = revenue - cost of goods sold", () => {
    expect(grossProfit(1000, 600)).toBe(400);
    expect(grossProfit(0, 0)).toBe(0);
  });

  it("net profit = gross profit - operating expenses", () => {
    expect(netProfit(400, 150)).toBe(250);
    expect(netProfit(400, 400)).toBe(0);
  });

  it("reports margins", () => {
    const pl = profitAndLoss({ revenue: 1000, costOfGoodsSold: 600, operatingExpenses: 150 });
    expect(pl.grossProfit).toBe(400);
    expect(pl.netProfit).toBe(250);
    expect(pl.grossMarginPercent).toBe(40);
    expect(pl.netMarginPercent).toBe(25);
  });

  it("does not divide by zero when there are no sales", () => {
    const pl = profitAndLoss({ revenue: 0, costOfGoodsSold: 0, operatingExpenses: 0 });
    expect(pl.grossMarginPercent).toBe(0);
    expect(pl.netMarginPercent).toBe(0);
  });

  it("handles a loss-making period", () => {
    const pl = profitAndLoss({ revenue: 500, costOfGoodsSold: 450, operatingExpenses: 200 });
    expect(pl.grossProfit).toBe(50);
    expect(pl.netProfit).toBe(-150);
  });
});

describe("cash rules", () => {
  it("counts money in and ignores money out", () => {
    expect(
      cashReceived([
        { direction: "in", amount: 500 },
        { direction: "out", amount: 200 },
      ]),
    ).toBe(500);
  });

  it("ignores voided payments", () => {
    expect(cashReceived([{ direction: "in", amount: 500, voided: true }])).toBe(0);
  });

  it("separates sales cash, debt repayments, stock and supplier payments", () => {
    const flow = cashFlow([
      { direction: "in", amount: 1000, source: "sale" },
      { direction: "in", amount: 400, source: "debt" },
      { direction: "out", amount: 700, source: "purchase" },
      { direction: "out", amount: 300, source: "debt" },
    ]);

    expect(flow.moneyIn).toBe(1400);
    expect(flow.moneyOut).toBe(1000);
    expect(flow.net).toBe(400);
    expect(flow.fromSales).toBe(1000);
    expect(flow.fromDebtRepayments).toBe(400);
    expect(flow.onStock).toBe(700);
    expect(flow.toSuppliers).toBe(300);
  });

  it("never lets a payment status be wrong", () => {
    expect(paymentStatus(1000, 1000)).toBe("paid");
    expect(paymentStatus(1000, 400)).toBe("partial");
    expect(paymentStatus(1000, 0)).toBe("unpaid");
    expect(paymentStatus(0, 0)).toBe("paid");
  });

  it("keeps balances non-negative", () => {
    expect(balanceOf(1000, 400)).toBe(600);
    expect(balanceOf(1000, 1200)).toBe(0);
  });
});

describe("stock rules", () => {
  it("refuses to oversell", () => {
    expect(stockAfterSale(10, 4)).toBe(6);
    expect(() => stockAfterSale(4, 10)).toThrow(/not enough stock/i);
  });

  it("computes the weighted average cost after a restock", () => {
    expect(weightedAverageCost(10, 300, 10, 350)).toBe(325);
    expect(weightedAverageCost(0, 0, 10, 350)).toBe(350);
  });

  it("flags low stock at the threshold", () => {
    expect(isLowStock(5, 5)).toBe(true);
    expect(isLowStock(4, 5)).toBe(true);
    expect(isLowStock(6, 5)).toBe(false);
  });
});
