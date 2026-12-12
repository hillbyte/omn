const PAYMENT_METHOD_TYPE_LABELS: Record<string, string> = {
  upi: 'UPI / QR',
  bank: 'Bank transfer',
  gateway_razorpay: 'Razorpay gateway',
  gateway_stripe: 'Stripe gateway',
  link: 'Payment link',
}

export function paymentMethodTypeLabel(type: string): string {
  return PAYMENT_METHOD_TYPE_LABELS[type] ?? 'Other approved option'
}
