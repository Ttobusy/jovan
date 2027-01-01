/** Spreadsheet import: what each type needs, and how to recognise its columns. */

export interface ImportField {
  key: string;
  label: string;
  required?: boolean;
  type: "text" | "money" | "date";
  match: RegExp;
}

export type ImportKind = "products" | "expenses" | "sales" | "customers" | "debts" | "employees";

const f = (key: string, label: string, type: ImportField["type"], match: RegExp, required = false): ImportField => ({ key, label, type, match, required });

export const IMPORT_KINDS: Record<ImportKind, { label: string; hint: string; fields: ImportField[]; example: string }> = {
  products: {
    label: "Products and stock",
    hint: "Your price list. Products you already have, by name, are left alone.",
    fields: [
      f("name", "Product name", "text", /name|product|item|description/i, true),
      f("price", "Selling price", "money", /sell|price|amount/i, true),
      f("cost", "Cost price", "money", /cost|buy|purchase/i),
      f("stock", "Quantity in stock", "money", /stock|qty|quantity|count|on hand/i),
      f("low_stock", "Low-stock level", "money", /low|reorder|minimum|threshold/i),
      f("sku", "Code (SKU)", "text", /sku|code|barcode/i),
    ],
    example: "Name,Selling price,Cost price,Quantity\nPeak Milk 900g,5200,4500,24\nIndomie carton,9800,8900,10",
  },
  expenses: {
    label: "Expenses or a bank statement",
    hint: "For a statement, choose the debit column as the amount. Rows with no debit are skipped.",
    fields: [
      f("date", "Date", "date", /date/i, true),
      f("description", "What it was for", "text", /desc|narration|remark|detail|particular|reference|for/i, true),
      f("amount", "Amount", "money", /debit|withdraw|money out|amount|paid/i, true),
      f("category", "Category", "text", /categ|type/i),
    ],
    example: "Date,Description,Amount,Category\n2026-12-01,Shop rent,45000,Rent\n2026-12-03,Generator fuel,18500,",
  },
  sales: {
    label: "Past sales",
    hint: "One row per sale, recorded as paid. They won't change your stock.",
    fields: [
      f("date", "Date", "date", /date/i, true),
      f("description", "What was sold", "text", /desc|item|product|narration|detail/i, true),
      f("amount", "Amount", "money", /amount|total|price|credit/i, true),
      f("customer", "Customer", "text", /customer|client|buyer|name/i),
    ],
    example: "Date,Item,Amount,Customer\n2026-12-01,2 bags of rice,156000,Mama Tolu",
  },
  customers: {
    label: "Customers",
    hint: "Names and phone numbers, used for receipts and reminders.",
    fields: [
      f("name", "Name", "text", /name|customer|client/i, true),
      f("phone", "Phone", "text", /phone|mobile|whatsapp|tel/i),
      f("email", "Email", "text", /mail/i),
    ],
    example: "Name,Phone\nAdaeze Obi,+2348012345678",
  },
  debts: {
    label: "Money customers owe you",
    hint: "Balances from your old notebook or system.",
    fields: [
      f("name", "Customer", "text", /name|customer|client|who/i, true),
      f("amount", "Amount owed", "money", /amount|owe|balance|debt/i, true),
      f("due", "Due date", "date", /due|date/i),
      f("phone", "Phone", "text", /phone|mobile|whatsapp/i),
    ],
    example: "Customer,Amount owed,Due date,Phone\nTunde Bello,34500,2027-01-15,+2348098765432",
  },
  employees: {
    label: "Staff and salaries",
    hint: "Owner only. Used to prepare payroll.",
    fields: [
      f("name", "Name", "text", /name|staff|employee/i, true),
      f("salary", "Monthly pay", "money", /salary|pay|wage|amount/i, true),
      f("job_title", "Role", "text", /role|title|job|position/i),
      f("phone", "Phone", "text", /phone|mobile/i),
    ],
    example: "Name,Role,Monthly pay\nAda Obi,Cashier,80000",
  },
};

/** RFC 4180 CSV, also accepting semicolons and tabs. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const head = src.slice(0, src.search(/\r|\n|$/));
  const sep = [",", ";", "\t"].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some(Boolean));
}

export function toMoney(value: string): string | null {
  const neg = /^\(.*\)$|^-|-$/.test(value.trim());
  const n = value.replace(/[^\d.]/g, "");
  if (!n || Number.isNaN(Number(n))) return null;
  return `${neg ? "-" : ""}${Math.round(Number(n) * 100) / 100}`;
}

const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");

/** Returns YYYY-MM-DD. Slashed dates are read day first, as banks here print them. */
export function toDate(value: string): string | null {
  const v = value.trim();
  let y = 0, m = 0, d = 0;
  let x: RegExpExecArray | null;
  if ((x = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(v))) [y, m, d] = [+x[1], +x[2], +x[3]];
  else if ((x = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(v))) [d, m, y] = [+x[1], +x[2], +x[3]];
  else if ((x = /^(\d{1,2})[-\s]([a-z]{3})[a-z]*[-\s,]+(\d{2,4})/i.exec(v))) [d, m, y] = [+x[1], MONTHS.indexOf(x[2].toLowerCase()) + 1, +x[3]];
  else return null;
  if (y < 100) y += 2000;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

/** Best guess at which column holds which field. The person can change it. */
export function guessMapping(kind: ImportKind, header: string[]): Record<string, number> {
  const used = new Set<number>();
  const map: Record<string, number> = {};
  for (const field of IMPORT_KINDS[kind].fields) {
    const at = header.findIndex((h, i) => !used.has(i) && field.match.test(h));
    map[field.key] = at;
    if (at >= 0) used.add(at);
  }
  return map;
}

export interface PreparedRow {
  line: number;
  values: Record<string, string>;
  problem?: string;
}

/** Clean every row and explain, row by row, what cannot be used. */
export function prepareRows(kind: ImportKind, rows: string[][], map: Record<string, number>): { ready: PreparedRow[]; problems: PreparedRow[]; blank: number } {
  const ready: PreparedRow[] = [];
  const problems: PreparedRow[] = [];
  let blank = 0;
  rows.forEach((row, i) => {
    const values: Record<string, string> = {};
    let problem: string | undefined;
    let skip = false;
    for (const field of IMPORT_KINDS[kind].fields) {
      const raw = map[field.key] >= 0 ? (row[map[field.key]] ?? "").trim() : "";
      if (!raw) {
        if (field.required && kind === "expenses" && field.key === "amount") skip = true;
        else if (field.required) problem ??= `${field.label} is empty`;
        continue;
      }
      const clean = field.type === "money" ? toMoney(raw) : field.type === "date" ? toDate(raw) : raw.slice(0, 300);
      if (clean === null) problem ??= `${field.label} “${raw.slice(0, 30)}” isn't a ${field.type === "date" ? "date" : "number"} I can read`;
      else if (field.type === "money" && Number(clean) === 0 && kind === "expenses") skip = true;
      else if (field.type === "money" && Number(clean) < 0) {
        // Statements often show money out as a negative number.
        if (kind === "expenses") values[field.key] = clean.slice(1);
        else problem ??= `${field.label} is negative`;
      } else values[field.key] = field.type === "date" ? `${clean}T12:00:00Z` : clean;
    }
    if (skip) blank++;
    else (problem ? problems : ready).push({ line: i + 2, values, problem });
  });
  return { ready, problems, blank };
}
