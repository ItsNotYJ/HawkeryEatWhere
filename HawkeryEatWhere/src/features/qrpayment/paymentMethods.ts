export const paymentMethods = ['Debit / Credit Card', 'Google Pay', 'Apple Pay', 'PayNow'] as const
export type PaymentMethod = typeof paymentMethods[number]

/** Accepts only payment methods supported by checkout and saved preferences. */
export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return paymentMethods.some(method => method === value)
}
