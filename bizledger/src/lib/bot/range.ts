import { dateOnly, resolveRange, startOfMonth } from "@/lib/period";
import type { Period } from "./types";

export function rangeOf(period: Period): { from: string; to: string } {
  if (period === "last_month") return { from: startOfMonth(new Date(), -1).toISOString(), to: startOfMonth().toISOString() };
  if (period === "year" || period === "last_year") {
    // The calendar year in Lagos: back from this month to January.
    const january = 1 - Number(currentPeriod().slice(5, 7));
    const now = new Date();
    return period === "year"
      ? { from: startOfMonth(now, january).toISOString(), to: resolveRange({ period: "today" }).to }
      : { from: startOfMonth(now, january - 12).toISOString(), to: startOfMonth(now, january).toISOString() };
  }
  return resolveRange({ period: period === "week" ? "7d" : period });
}

/** The first day of this month in Lagos, as YYYY-MM-DD. */
export function currentPeriod(): string {
  // Noon, so the calendar month is right in any time zone.
  return dateOnly(new Date(startOfMonth().getTime() + 12 * 3_600_000));
}
