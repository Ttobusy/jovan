// The JOVAN collection account, read from platform settings with a safe fallback.
import { supabase } from './supabase.js';
import { escapeHtml } from './ui.js';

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

export function paymentDetailsHtml(d, { heading = 'JOVAN collection account', amountKobo = null, money = null } = {}) {
  const rows = [
    ['Bank', d.bank_name],
    ['Account number', d.account_number],
    ['Account name', d.account_name]
  ];
  if (amountKobo !== null && money) rows.push(['Amount to send', money(amountKobo)]);
  return `
    <div class="card card-flat" data-payment-details>
      <span class="eyebrow">${escapeHtml(heading)}</span>
      ${rows.map(([label, value]) => `
        <div class="order-line">
          <span>${escapeHtml(label)}</span>
          <span><strong>${escapeHtml(value)}</strong>
            <button class="btn btn-sm btn-ghost" type="button" data-copy="${escapeHtml(value)}" aria-label="Copy ${escapeHtml(label)}">Copy</button>
          </span>
        </div>`).join('')}
      <p class="tiny muted" style="margin-top:8px">${escapeHtml(d.instructions || '')}</p>
    </div>`;
}
