// Refunds of bank-transfer orders. JOVAN only records them: whoever received
// the money sends it back.
export const TRANSFER_METHODS = ['manual_transfer', 'vendor_direct'];

export function canRecordRefund(order) {
  return TRANSFER_METHODS.includes(order?.payment_method) && order.payment_status === 'success';
}

export function refundMessage(method, amountKobo) {
  const amount = (Number(amountKobo) / 100).toLocaleString('en-NG');
  return method === 'vendor_direct'
    ? `A refund of ${amount} Naira was recorded. The store sends it from its own account. If it has not reached you, contact the store first, then JOVAN support.`
    : `A refund of ${amount} Naira was recorded. It is sent back from the JOVAN account.`;
}
