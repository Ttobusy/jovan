// The JOVAN collection account, read from platform settings with a safe fallback.
import { supabase } from './supabase.js';

export const FALLBACK_DETAILS = {
  bank_name: 'Opay',
  account_number: '08144438584',
  account_name: 'HADASSAH',
  instructions: 'JOVAN account (account name HADASSAH) for vendor commission and bundle payments. Put your order or bundle reference in the narration. Never send customer order money here.'
};

export async function fetchPaymentDetails() {
  if (!supabase) return FALLBACK_DETAILS;
  try {
    const { data } = await supabase.from('platform_settings').select('value').eq('key', 'payment_details').maybeSingle();
    return { ...FALLBACK_DETAILS, ...(data?.value || {}) };
  } catch {
    return FALLBACK_DETAILS;
  }
}
