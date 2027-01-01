import { round2 } from "./accounting/money";

/** Currency symbols we ship by default; anything else falls back to the code. */
const SYMBOLS: Record<string, string> = {
  NGN: "₦",
  GHS: "₵",
  KES: "KSh",
  ZAR: "R",
  USD: "$",
  GBP: "£",
  EUR: "€",
};

export function currencySymbol(currency: string | null | undefined): string {
  if (!currency) return "₦";
  return SYMBOLS[currency.toUpperCase()] ?? currency.toUpperCase() + " ";
}

export interface MoneyFormatOptions {
  currency?: string | null;
  symbol?: string | null;
  /** Hide the symbol (used in dense table cells). */
  bare?: boolean;
  /** Show no decimals when the value is a whole number. */
  compactDecimals?: boolean;
}

/** Format an amount for display: ₦12,500.00 */
export function formatMoney(
  amount: number | null | undefined,
  options: MoneyFormatOptions = {},
): string {
  const value = round2(amount ?? 0);
  const decimals = options.compactDecimals && Number.isInteger(value) ? 0 : 2;
  const formatted = Math.abs(value).toLocaleString("en-NG", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const sign = value < 0 ? "-" : "";
  if (options.bare) return sign + formatted;
  const symbol = options.symbol ?? currencySymbol(options.currency);
  return `${sign}${symbol}${formatted}`;
}

/** Compact display for cards: ₦1.2m, ₦45k */
export function formatMoneyCompact(amount: number | null | undefined, options: MoneyFormatOptions = {}): string {
  const value = round2(amount ?? 0);
  const abs = Math.abs(value);
  const symbol = options.symbol ?? currencySymbol(options.currency);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000_000) return `${sign}${symbol}${(abs / 1_000_000_000).toFixed(1)}b`;
  if (abs >= 1_000_000) return `${sign}${symbol}${(abs / 1_000_000).toFixed(1)}m`;
  if (abs >= 10_000) return `${sign}${symbol}${(abs / 1_000).toFixed(0)}k`;
  return formatMoney(value, options);
}

export function formatQty(qty: number | null | undefined): string {
  const v = round2(qty ?? 0);
  return Number.isInteger(v) ? v.toLocaleString("en-NG") : v.toLocaleString("en-NG", { maximumFractionDigits: 3 });
}

export function formatPercent(value: number | null | undefined, withSign = true): string {
  const v = round2(value ?? 0);
  const sign = withSign && v > 0 ? "+" : "";
  return `${sign}${v.toFixed(1)}%`;
}

// One zone for everyone, so a receipt shows the same day on the server and on any phone.
const timeZone = process.env.NEXT_PUBLIC_TIME_ZONE ?? "Africa/Lagos";
const dateFmt = new Intl.DateTimeFormat("en-NG", { timeZone, day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-NG", { timeZone, hour: "numeric", minute: "2-digit" });
const shortFmt = new Intl.DateTimeFormat("en-NG", { timeZone, day: "numeric", month: "short" });
const weekdayFmt = new Intl.DateTimeFormat("en-NG", { timeZone, weekday: "short", day: "numeric", month: "short" });

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return dateFmt.format(d);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return `${dateFmt.format(d)}, ${timeFmt.format(d)}`;
}

export function formatTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  return timeFmt.format(d);
}

export function formatShortDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return shortFmt.format(d);
}

export function formatWeekday(value: string | Date): string {
  return weekdayFmt.format(typeof value === "string" ? new Date(value) : value);
}

/** "3 days ago", "in 2 days" - used for due dates and overdue debts. */
export function formatRelative(value: string | Date | null | undefined, now = new Date()): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  const diffMs = d.getTime() - now.getTime();
  const days = Math.round(diffMs / 86_400_000);
  if (Math.abs(days) < 1) {
    const hours = Math.round(diffMs / 3_600_000);
    if (hours === 0) return "today";
    return hours > 0 ? `in ${hours}h` : `${Math.abs(hours)}h ago`;
  }
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${Math.abs(days)} days ago`;
}

export function initials(name: string | null | undefined): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}

/** Build a wa.me link for the one-tap WhatsApp debt reminder. */
export function whatsappLink(phone: string | null | undefined, message: string): string {
  const digits = (phone ?? "").replace(/[^\d+]/g, "").replace(/^\+/, "");
  const text = encodeURIComponent(message);
  if (!digits) return `https://wa.me/?text=${text}`;
  return `https://wa.me/${digits}?text=${text}`;
}

/** Turn a number of days into a plain-language phrase for overdue lists. */
export function overduePhrase(dueDate: string | Date | null | undefined, now = new Date()): string {
  if (!dueDate) return "No due date";
  const d = typeof dueDate === "string" ? new Date(dueDate) : dueDate;
  const days = Math.floor((now.getTime() - d.getTime()) / 86_400_000);
  if (days <= 0) return "Due today";
  if (days === 1) return "1 day overdue";
  return `${days} days overdue`;
}
