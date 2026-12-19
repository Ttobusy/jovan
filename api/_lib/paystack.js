import crypto from 'node:crypto';

const BASE = 'https://api.paystack.co';

function secret() {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw Object.assign(new Error('Paystack is not configured on the server'), { status: 503 });
  return key;
}

export async function paystack(path, { method = 'GET', body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      authorization: `Bearer ${secret()}`,
      ...(body ? { 'content-type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload.status === false) {
    const message = payload.message || `Paystack request failed (${res.status})`;
    throw Object.assign(new Error(message), { status: 502, code: 'paystack' });
  }
  return payload.data;
}

export function initializeTransaction({ email, amountKobo, reference, callbackUrl, metadata, splitCode, split }) {
  const body = {
    email,
    amount: amountKobo,
    currency: 'NGN',
    reference,
    callback_url: callbackUrl,
    metadata
  };
  if (splitCode) body.split_code = splitCode;
  else if (split?.subaccounts?.length) body.split = split;
  return paystack('/transaction/initialize', { method: 'POST', body });
}

export function verifyTransaction(reference) {
  return paystack(`/transaction/verify/${encodeURIComponent(reference)}`);
}

export function createSubaccount({ businessName, bankCode, accountNumber, percentageCharge = 0 }) {
  return paystack('/subaccount', {
    method: 'POST',
    body: {
      business_name: businessName,
      bank_code: bankCode,
      account_number: accountNumber,
      percentage_charge: percentageCharge
    }
  });
}

export function listBanks() {
  return paystack('/bank?currency=NGN&country=nigeria');
}

export function createTransferRecipient({ name, accountNumber, bankCode }) {
  return paystack('/transferrecipient', {
    method: 'POST',
    body: { type: 'nuban', name, account_number: accountNumber, bank_code: bankCode, currency: 'NGN' }
  });
}

export function initiateTransfer({ amountKobo, recipient, reason, reference }) {
  return paystack('/transfer', {
    method: 'POST',
    body: { source: 'balance', amount: amountKobo, recipient, reason, reference }
  });
}

export function refundTransaction({ reference, amountKobo }) {
  const body = { transaction: reference };
  if (amountKobo) body.amount = amountKobo;
  return paystack('/refund', { method: 'POST', body });
}

export function verifySignature(rawBody, signature) {
  if (!signature) return false;
  const expected = crypto.createHmac('sha512', secret()).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
