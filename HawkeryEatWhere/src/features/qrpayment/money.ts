import type { PurchasePayload } from '../../contract/featureInterfaces'
export const TRANSACTION_LIMIT_CENTS = 100_000
export const POINTS_PER_SGD = 1.5
export type Allocation = PurchasePayload['allocation']
export type MoneyResult = { ok: true; cents: number } | { ok: false; reason: 'empty' | 'nonpositive' | 'too_many_dp' | 'over_limit' }
/** Parses decimal SGD without floating point rounding. The optional limit is in cents. */
export function parseSgdToCents(input: string, limit = TRANSACTION_LIMIT_CENTS): MoneyResult {
  const value = input.trim()
  if (!value) return { ok: false, reason: 'empty' }
  if (!/^\d+(\.\d+)?$/.test(value)) return { ok: false, reason: 'nonpositive' }
  const [whole, fraction = ''] = value.split('.')
  if (fraction.length > 2) return { ok: false, reason: 'too_many_dp' }
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  if (cents <= 0) return { ok: false, reason: 'nonpositive' }
  if (!Number.isSafeInteger(cents) || cents > limit) return { ok: false, reason: 'over_limit' }
  return { ok: true, cents }
}
/** Formats integer cents as decimal SGD with two places. */
export function formatCentsToSgd(cents: number): string { return (cents / 100).toFixed(2) }
/** Checks every required part and the exact sum at the purchase trust boundary. */
export function validateAllocation(total: number, allocation: Allocation): boolean {
  if (!allocation || !Number.isSafeInteger(total) || total <= 0) return false
  const parts = ['generalCents', 'supermarketCents', 'voucherCents', 'otherCents', 'cashCents'] as const
  return parts.every(key => Number.isSafeInteger(allocation[key]) && allocation[key] >= 0) && parts.reduce((sum, key) => sum + allocation[key], 0) === total
}
/** Returns the category eligible balance in cents. */
export function eligibleCdcCents(wallet: { generalCents: number; supermarketCents: number }, isSupermarket: boolean): number {
  return wallet.generalCents + (isSupermarket ? wallet.supermarketCents : 0)
}

/** Applies immediate cashback to non voucher funding, preserving category order and integer cents. Throws if funding cannot cover cashback. */
export function applyCashback(allocation: Allocation, cashbackCents: number): Allocation {
  if (!Number.isSafeInteger(cashbackCents) || cashbackCents < 0 || Object.values(allocation).some(value => !Number.isSafeInteger(value) || value < 0)) throw new Error('Invalid cashback allocation.')
  const result = { ...allocation }
  let remaining = cashbackCents
  for (const key of ['otherCents', 'cashCents', 'generalCents', 'supermarketCents'] as const) {
    const deduction = Math.min(result[key], remaining)
    result[key] -= deduction
    remaining -= deduction
  }
  if (remaining !== 0) throw new Error('Invalid cashback allocation.')
  return result
}
