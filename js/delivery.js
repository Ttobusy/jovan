// What a store charges for delivery, in the store's own numbers.
import { supabase } from './supabase.js';
import { formatNaira } from './money.js';

export async function fetchDelivery(vendorIds) {
  if (!supabase || !vendorIds.length) return {};
  const { data } = await supabase.from('vendors').select('id, delivery_fee_kobo, free_delivery_threshold_kobo').in('id', [...new Set(vendorIds)]);
  return Object.fromEntries((data || []).map((v) => [v.id, v]));
}
export function deliveryText(v, size = 'short') {
  if (!v) return 'Shown at checkout';
  const fee = Number(v.delivery_fee_kobo) || 0, free = Number(v.free_delivery_threshold_kobo) || 0;
  if (!fee) return 'No delivery fee';
  return `${formatNaira(fee)}${free ? `, ${size === 'full' ? 'free on' : 'or free on'} orders from ${formatNaira(free)}` : ''}`;
}
