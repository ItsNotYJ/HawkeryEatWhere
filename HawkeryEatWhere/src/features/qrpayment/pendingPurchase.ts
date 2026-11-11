import type { CommitInput, PurchasePayload } from '../../contract/featureInterfaces'
import { validateAllocation } from './money'
/** Restores a pending owner request across tab changes and reloads. The server still validates every field. */
export function readPendingPurchase(uid: string): CommitInput<PurchasePayload> | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(`hew-pending-purchase-${uid}`) ?? 'null')
    return value && typeof value.requestId === 'string' && value.payload && Number.isSafeInteger(value.payload.cashbackCents ?? 0) && (value.payload.cashbackCents ?? 0) >= 0 && validateAllocation(value.payload.amountCents - (value.payload.cashbackCents ?? 0), value.payload.allocation) ? value : null
  } catch { return null }
}
/** Saves or clears an owner pending request. Unavailable session storage does not prevent an in memory retry. */
export function savePendingPurchase(uid: string, input: CommitInput<PurchasePayload> | null): void {
  try {
    if (input) sessionStorage.setItem(`hew-pending-purchase-${uid}`, JSON.stringify(input))
    else sessionStorage.removeItem(`hew-pending-purchase-${uid}`)
  } catch { /* Storage may be disabled by browser privacy settings. */ }
}
