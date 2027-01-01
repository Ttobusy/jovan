"use client";

import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { useState } from "react";
import autoTable from "jspdf-autotable";
import { jsPDF } from "jspdf";
import type { Worksheet } from "exceljs";
import { dateOnly } from "@/lib/period";
import { Button } from "@/components/ui/button";

export interface PnlDay {
  date: string;
  revenue: number;
  cogs: number;
  expenses: number;
  net: number;
}
export interface CashDay {
  date: string;
  in: number;
  out: number;
  net: number;
}
export interface BreakdownItem {
  category: string;
  amount: number;
  count: number;
}
export interface SellerItem {
  product_id: string;
  name: string;
  qty: number;
  revenue: number;
  profit: number;
  orders: number;
}
export interface PnlData {
  revenue: number;
  tax_collected: number;
  cogs: number;
  gross_profit: number;
  sales_count: number;
  voided_count: number;
  expenses: number;
  net_profit: number;
  expense_breakdown: BreakdownItem[];
  by_day: PnlDay[];
}
export interface CashData {
  cash_in: number;
  cash_out: number;
  net_cash: number;
  from_sales: number;
  from_debt_repayments: number;
  on_expenses: number;
  on_stock: number;
  to_suppliers: number;
  by_day: CashDay[];
}

const TAB_TITLES: Record<string, string> = {
  pnl: "Profit & loss",
  cash: "Cash flow",
  sellers: "Best sellers",
  expenses: "Expense breakdown",
};

export function ReportExports({
  businessName,
  rangeLabel,
  from,
  to,
  currency,
  tab,
  pnl,
  cash,
  sellers,
  breakdown,
}: {
  businessName: string;
  rangeLabel: string;
  from: string;
  to: string;
  currency: string;
  tab: string;
  pnl: PnlData;
  cash: CashData;
  sellers: SellerItem[];
  breakdown: BreakdownItem[];
}) {
  const [busy, setBusy] = useState<"excel" | "pdf" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The PDF font has no naira sign, so amounts are plain and the currency is named at the top.
  const money = (value: number) => value.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fileBase = `${businessName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "business"}-report-${dateOnly(new Date(from))}`;

  function save(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function exportExcel() {
    setBusy("excel");
    setError(null);
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      wb.creator = "BizLedger";
      wb.created = new Date();

      const header = (sheet: Worksheet, columns: Array<{ header: string; key: string; width: number }>) => {
        sheet.columns = columns;
        const row = sheet.getRow(1);
        row.font = { bold: true, color: { argb: "FFFFFFFF" } };
        row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0E3B2E" } };
        row.height = 24;
      };

      const pnlSheet = wb.addWorksheet("Profit & loss");
      header(pnlSheet, [
        { header: "Line", key: "line", width: 32 },
        { header: "Amount", key: "amount", width: 20 },
      ]);
      pnlSheet.addRows([
        { line: "Revenue (before tax)", amount: pnl.revenue },
        { line: "Tax collected", amount: pnl.tax_collected },
        { line: "Cost of goods sold", amount: pnl.cogs },
        { line: "Gross profit", amount: pnl.gross_profit },
        { line: "Operating expenses", amount: pnl.expenses },
        { line: "Net profit", amount: pnl.net_profit },
        { line: "Sales count", amount: pnl.sales_count },
        { line: "Voided sales", amount: pnl.voided_count },
      ]);
      pnlSheet.addRow([]);
      pnlSheet.addRow(["By day", "Revenue", "Expenses", "Net"]);
      for (const day of pnl.by_day) {
        pnlSheet.addRow([day.date, day.revenue, day.expenses, day.net]);
      }

      const cashSheet = wb.addWorksheet("Cash flow");
      header(cashSheet, [
        { header: "Line", key: "line", width: 32 },
        { header: "Amount", key: "amount", width: 20 },
      ]);
      cashSheet.addRows([
        { line: "Cash in", amount: cash.cash_in },
        { line: "Cash out", amount: cash.cash_out },
        { line: "Net cash", amount: cash.net_cash },
        { line: "From sales", amount: cash.from_sales },
        { line: "From debt repayments", amount: cash.from_debt_repayments },
        { line: "Running costs", amount: cash.on_expenses },
        { line: "Spent on stock", amount: cash.on_stock },
        { line: "Paid to suppliers", amount: cash.to_suppliers },
      ]);
      cashSheet.addRow([]);
      cashSheet.addRow(["By day", "In", "Out", "Net"]);
      for (const day of cash.by_day) {
        cashSheet.addRow([day.date, day.in, day.out, day.net]);
      }

      const sellersSheet = wb.addWorksheet("Best sellers");
      header(sellersSheet, [
        { header: "Product", key: "name", width: 36 },
        { header: "Quantity", key: "qty", width: 14 },
        { header: "Revenue", key: "revenue", width: 20 },
        { header: "Profit", key: "profit", width: 20 },
        { header: "Orders", key: "orders", width: 12 },
      ]);
      sellersSheet.addRows(sellers);

      const breakdownSheet = wb.addWorksheet("Expense breakdown");
      header(breakdownSheet, [
        { header: "Category", key: "category", width: 36 },
        { header: "Amount", key: "amount", width: 20 },
        { header: "Count", key: "count", width: 12 },
      ]);
      breakdownSheet.addRows(breakdown);

      wb.eachSheet((sheet) => sheet.eachRow((row) => row.eachCell((cell) => {
        if (typeof cell.value === "number") cell.numFmt = Number.isInteger(cell.value) ? "#,##0" : "#,##0.00";
      })));

      const buffer = await wb.xlsx.writeBuffer();
      save(new Blob([buffer as BlobPart], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }), `${fileBase}.xlsx`);
    } catch {
      setError("Could not build the Excel file. Try the PDF instead.");
    } finally {
      setBusy(null);
    }
  }

  function exportPdf() {
    setBusy("pdf");
    setError(null);
    try {
      const doc = new jsPDF({ unit: "pt", format: "a4" });
      const title = TAB_TITLES[tab] ?? "Report";
      doc.setFontSize(16);
      doc.text(businessName, 40, 44);
      doc.setFontSize(12);
      doc.text(`${title} · ${rangeLabel}`, 40, 64);
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text(`Currency: ${currency} · Generated ${new Date().toLocaleDateString("en-NG")}`, 40, 80);
      doc.setTextColor(15, 23, 42);

      if (tab === "pnl") {
        autoTable(doc, {
          headStyles: { fillColor: [14, 59, 46] },
          startY: 96,
          head: [["Line", "Amount"]],
          body: [
            ["Revenue (before tax)", money(pnl.revenue)],
            ["Tax collected", money(pnl.tax_collected)],
            ["Cost of goods sold", money(pnl.cogs)],
            ["Gross profit", money(pnl.gross_profit)],
            ["Operating expenses", money(pnl.expenses)],
            ["Net profit", money(pnl.net_profit)],
            ["Sales", String(pnl.sales_count)],
            ["Voided sales", String(pnl.voided_count)],
          ],
        });
        if (pnl.by_day.length > 0) {
          autoTable(doc, {
          headStyles: { fillColor: [14, 59, 46] },
            head: [["Day", "Revenue", "Expenses", "Net"]],
            body: pnl.by_day.map((d) => [d.date, money(d.revenue), money(d.expenses), money(d.net)]),
          });
        }
      } else if (tab === "cash") {
        autoTable(doc, {
          headStyles: { fillColor: [14, 59, 46] },
          startY: 96,
          head: [["Line", "Amount"]],
          body: [
            ["Cash in", money(cash.cash_in)],
            ["Cash out", money(cash.cash_out)],
            ["Net cash", money(cash.net_cash)],
            ["From sales", money(cash.from_sales)],
            ["From debt repayments", money(cash.from_debt_repayments)],
            ["Running costs", money(cash.on_expenses)],
            ["Spent on stock", money(cash.on_stock)],
            ["Paid to suppliers", money(cash.to_suppliers)],
          ],
        });
        if (cash.by_day.length > 0) {
          autoTable(doc, {
          headStyles: { fillColor: [14, 59, 46] },
            head: [["Day", "In", "Out", "Net"]],
            body: cash.by_day.map((d) => [d.date, money(d.in), money(d.out), money(d.net)]),
          });
        }
      } else if (tab === "sellers") {
        autoTable(doc, {
          headStyles: { fillColor: [14, 59, 46] },
          startY: 96,
          head: [["Product", "Qty", "Revenue", "Profit", "Orders"]],
          body: sellers.map((s) => [s.name, String(s.qty), money(s.revenue), money(s.profit), String(s.orders)]),
        });
      } else {
        autoTable(doc, {
          headStyles: { fillColor: [14, 59, 46] },
          startY: 96,
          head: [["Category", "Amount", "Count"]],
          body: breakdown.map((b) => [b.category, money(b.amount), String(b.count)]),
        });
      }

      const pages = doc.getNumberOfPages();
      for (let page = 1; page <= pages; page++) {
        doc.setPage(page);
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(`BizLedger · ${businessName} · ${rangeLabel}`, 40, doc.internal.pageSize.getHeight() - 28);
        doc.text(`Page ${page} of ${pages}`, doc.internal.pageSize.getWidth() - 90, doc.internal.pageSize.getHeight() - 28);
      }
      doc.save(`${fileBase}-${tab}.pdf`);
    } catch {
      setError("Could not build the PDF. Try the Excel export instead.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" onClick={exportExcel} loading={busy === "excel"}>
          <FileSpreadsheet className="size-4" />
          {busy === "excel" ? "Preparing Excel…" : "Excel"}
        </Button>
        <Button type="button" variant="secondary" onClick={exportPdf} loading={busy === "pdf"}>
          <FileText className="size-4" />
          {busy === "pdf" ? "Preparing PDF…" : "PDF"}
        </Button>
      </div>
      {error && <p role="alert" className="text-xs font-medium text-negative">{error}</p>}
      <p className="hidden items-center gap-1 text-[11px] text-faint sm:flex">
        <Download className="size-3" aria-hidden />
        Excel includes every section; PDF includes this tab.
      </p>
    </div>
  );
}
