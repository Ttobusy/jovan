import { formatShortDate } from "./format";

export const RANGE_KEYS = ["today", "yesterday", "7d", "30d", "month", "custom"] as const;
export type RangeKey = (typeof RANGE_KEYS)[number];

export interface PeriodRange {
  from: string;
  to: string;
  key: RangeKey;
  label: string;
}

/**
 * Days begin at midnight in West Africa Time, wherever the server runs.
 * Hosts run on UTC, which would file sales made between midnight and 1am in
 * Lagos under the day before.
 */
const OFFSET_MS = Number(process.env.NEXT_PUBLIC_UTC_OFFSET_MINUTES ?? 60) * 60_000;
const DAY_MS = 86_400_000;

function startOfDay(d: Date): Date {
  return new Date(Math.floor((d.getTime() + OFFSET_MS) / DAY_MS) * DAY_MS - OFFSET_MS);
}

/** First day of the month that is `shift` months away from `d`. */
export function startOfMonth(d: Date = new Date(), shift = 0): Date {
  const local = new Date(d.getTime() + OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + shift, 1) - OFFSET_MS);
}

/** Calendar day of the month, 1 to 31, in the business's time. */
export function dayOfMonth(d: Date = new Date()): number {
  return new Date(d.getTime() + OFFSET_MS).getUTCDate();
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * DAY_MS);
}

function parseDateOnly(value: string | undefined): Date | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - OFFSET_MS);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Turn the period chips / URL params into an exclusive [from, to) ISO range.
 * Mirrors the logic on the dashboard so reports and lists agree.
 */
export function resolveRange(
  params: Record<string, string | undefined>,
  fallback: RangeKey = "month",
): PeriodRange {
  const raw = params.period as RangeKey | undefined;
  const key: RangeKey = raw && (RANGE_KEYS as readonly string[]).includes(raw) ? raw : fallback;
  const now = new Date();
  const today = startOfDay(now);

  switch (key) {
    case "today":
      return { from: today.toISOString(), to: addDays(today, 1).toISOString(), key, label: "Today" };
    case "yesterday": {
      const start = addDays(today, -1);
      return { from: start.toISOString(), to: today.toISOString(), key, label: "Yesterday" };
    }
    case "7d":
      return {
        from: addDays(today, -6).toISOString(),
        to: addDays(today, 1).toISOString(),
        key,
        label: "Last 7 days",
      };
    case "30d":
      return {
        from: addDays(today, -29).toISOString(),
        to: addDays(today, 1).toISOString(),
        key,
        label: "Last 30 days",
      };
    case "custom": {
      const fromDate = parseDateOnly(params.from) ?? addDays(today, -29);
      const toDate = parseDateOnly(params.to) ?? today;
      const from = startOfDay(fromDate);
      const to = addDays(startOfDay(toDate), 1);
      if (to <= from) {
        return {
          from: from.toISOString(),
          to: addDays(from, 1).toISOString(),
          key: "custom",
          label: formatShortDate(from),
        };
      }
      return {
        from: from.toISOString(),
        to: to.toISOString(),
        key: "custom",
        label: `${formatShortDate(from)} – ${formatShortDate(addDays(to, -1))}`,
      };
    }
    case "month":
    default: {
      const first = startOfMonth(now);
      return { from: first.toISOString(), to: addDays(today, 1).toISOString(), key: "month", label: "This month" };
    }
  }
}

export interface ListRange {
  from: string | null;
  to: string | null;
  key: RangeKey | "all";
  label: string;
}

/** Range for list pages - the same chips, plus "all" for no date filter. */
export function resolveListRange(
  params: Record<string, string | undefined>,
  fallback: RangeKey = "30d",
): ListRange {
  if (params.period === "all") return { from: null, to: null, key: "all", label: "All time" };
  const range = resolveRange(params, fallback);
  return { from: range.from, to: range.to, key: range.key, label: range.label };
}

/** The moment `days` from now; negative for the past. */
export function daysFromNow(days: number): Date {
  return addDays(new Date(), days);
}

/** YYYY-MM-DD for `<input type="date">` defaults. */
export function dateOnly(value: string | Date = new Date()): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return new Date(d.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}
