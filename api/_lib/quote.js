// What an order will cost, before it is placed. Mirrors place_order in
// Postgres, which stays the authority: this never writes anything.
export function quoteTotals({ lines, vendors, discount = null }) {
  const subtotals = {};
  for (const l of lines) subtotals[l.vendor_id] = (subtotals[l.vendor_id] || 0) + Number(l.price_kobo) * l.quantity;
  const subtotal = Object.values(subtotals).reduce((n, x) => n + x, 0);
  let delivery = 0;
  let freeFrom = null;
  for (const [id, sub] of Object.entries(subtotals)) {
    const v = vendors.find((x) => x.id === id) || {};
    const limit = v.free_delivery_threshold_kobo == null ? null : Number(v.free_delivery_threshold_kobo);
    if (limit !== null && sub >= limit) continue;
    delivery += Number(v.delivery_fee_kobo || 0);
    if (limit !== null && Number(v.delivery_fee_kobo) > 0) freeFrom = limit - sub;
  }
  let off = 0;
  if (discount) {
    off = discount.kind === 'percent' ? Math.floor(subtotal * Number(discount.value) / 100) : Number(discount.value);
    off = Math.min(off, subtotal);
  }
  return {
    subtotal_kobo: subtotal, delivery_kobo: delivery, discount_kobo: off,
    total_kobo: Math.max(subtotal + delivery - off, 0),
    free_delivery_gap_kobo: Object.keys(subtotals).length === 1 ? freeFrom : null
  };
}

/** Same rules as place_order. Returns a message, or '' when the code is usable. */
export function discountProblem(row, vendorIds, now = new Date()) {
  if (!row || !row.active || new Date(row.starts_at || 0) > now || (row.ends_at && new Date(row.ends_at) <= now)
    || (row.max_uses != null && Number(row.uses) >= Number(row.max_uses))) return 'That discount code is not valid';
  if (row.vendor_id && !vendorIds.includes(row.vendor_id)) return 'That discount code does not apply to this order';
  return '';
}
