/**
 * Money helpers.
 *
 * All amounts are plain numbers with 2 decimal places (NGN has no sub-unit
 * in practice). Every arithmetic step that can introduce floating point
 * drift is rounded through `round2`, so totals calculated here always match
 * the totals stored in Postgres (which uses numeric(16,2)).
 */

export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export const round3 = (n: number): number => Math.round((n + Number.EPSILON) * 1000) / 1000;

/** Never let a money value go negative through rounding. */
export const clampMoney = (n: number): number => Math.max(0, round2(n));

/** Add money values, rounding once at the end. */
export const sumMoney = (...values: number[]): number => round2(values.reduce((a, b) => a + b, 0));

/** Multiply a quantity by a unit price, rounded to money precision. */
export const multiply = (qty: number, unit: number): number => round2(qty * unit);

/** Percentage change between two periods. Returns null when no baseline. */
export const percentChange = (current: number, previous: number): number | null => {
  if (previous === 0) return current === 0 ? 0 : null;
  return round2(((current - previous) / Math.abs(previous)) * 100);
};

/** Apply a percentage discount to an amount. */
export const percentOf = (amount: number, percent: number): number => round2((amount * percent) / 100);

export const isZero = (n: number): boolean => Math.abs(n) < 0.005;
