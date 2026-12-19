// Naira money helpers. All amounts are integers in kobo.
const nf = new Intl.NumberFormat('en-NG', { maximumFractionDigits: 2 });
const nfKobo = new Intl.NumberFormat('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function koboToNaira(kobo) {
  return Number(kobo || 0) / 100;
}

export function nairaToKobo(naira) {
  return Math.round(Number(naira || 0) * 100);
}

/** Format kobo as ₦12,500 (decimals only when kobo are non-zero). */
export function formatNaira(kobo) {
  const value = koboToNaira(kobo);
  const hasKobo = Math.round(Number(kobo || 0)) % 100 !== 0;
  return '₦' + (hasKobo ? nfKobo.format(value) : nf.format(Math.trunc(value)));
}

/** Parse a user-typed naira amount ("12,500.50") into kobo. Returns null if invalid. */
export function parseNairaInput(input) {
  const cleaned = String(input ?? '').replace(/[₦,\s]/g, '');
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  return nairaToKobo(cleaned);
}

/** Split a total into per-vendor Paystack shares that sum to <= 100. */
export function splitShares(vendorTotals, total) {
  if (!total || total <= 0) return [];
  const shares = Object.entries(vendorTotals).map(([vendorId, amount]) => ({
    vendorId,
    share: Math.floor((amount / total) * 10000) / 100 // 2 decimals, rounded down
  }));
  return shares.filter((s) => s.share > 0);
}
