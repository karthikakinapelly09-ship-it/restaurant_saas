export function buildUpiTransactionReference(orderNumber: number, orderId?: string): string {
  const shortId = orderId ? `-${orderId.replace(/-/g, '').slice(0, 8).toUpperCase()}` : '';
  return `ORD-${orderNumber}${shortId}`;
}

export function buildUpiDeepLink(params: {
  upiId: string;
  payeeName: string;
  amount: string;
  currency?: string;
  orderNumber: number;
  orderId?: string;
}): string {
  const parsedAmount = Number.parseFloat(params.amount);
  const formattedAmount = Number.isFinite(parsedAmount) ? parsedAmount.toFixed(2) : params.amount;
  const transactionRef = buildUpiTransactionReference(params.orderNumber, params.orderId);

  const query = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.payeeName.trim(),
    tr: transactionRef,
    tn: `Order #${params.orderNumber}`,
    am: formattedAmount,
    cu: (params.currency ?? 'INR').trim().toUpperCase(),
  });
  return `upi://pay?${query.toString()}`;
}
