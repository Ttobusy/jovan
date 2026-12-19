// Commission math used by previews and calculators. The authoritative
// calculation runs in Postgres (place_order) - keep the two in step.
export function commissionKobo(amountKobo, bps) {
  const amount = Math.max(0, Math.round(Number(amountKobo) || 0));
  const rate = Math.min(Math.max(Number(bps) || 0, 0), 10000);
  return Math.floor((amount * rate) / 10000);
}

export function vendorNetKobo(amountKobo, bps) {
  const amount = Math.max(0, Math.round(Number(amountKobo) || 0));
  return amount - commissionKobo(amount, bps);
}
