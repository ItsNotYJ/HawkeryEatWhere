import { collection, doc, getDoc, getDocs, orderBy, query } from 'firebase/firestore'
import { db } from '../../lib/firestore'
import { stubStore } from '../../contract/stubs/stubs'
import { requireOwner, timestampMs, usesRealPayments } from './cdcWalletService'
import type { DigitalReceipt, PaymentTransaction } from './models'
/** Lists only the authenticated owner purchases. Retrieval errors propagate. */
export async function listTransactions(uid: string): Promise<PaymentTransaction[]> {
  requireOwner(uid)
  if (!usesRealPayments) return [...(stubStore.get(uid)?.transactions ?? [])].reverse() as PaymentTransaction[]
  if (!db) throw new Error('Firebase is unavailable.')
  const snapshot = await getDocs(query(collection(db, 'users', uid, 'transactions'), orderBy('at', 'desc')))
  return snapshot.docs.map(d => ({ ...d.data(), transactionId: d.id, at: timestampMs(d.data().at) }) as PaymentTransaction)
}
/** Reads an owner receipt, including persisted voucher purchases in local payment mode. Missing records return null and retrieval errors propagate. */
export async function readReceipt(uid: string, transactionId: string): Promise<DigitalReceipt | null> {
  requireOwner(uid)
  if (!usesRealPayments) {
    const record = stubStore.get(uid)?.receipts.find(t => t.transactionId === transactionId) as Omit<DigitalReceipt, 'cdcAppliedCents' | 'voucherAppliedCents'> | undefined
    return record ? { ...record, cdcAppliedCents: record.allocation.generalCents + record.allocation.supermarketCents, voucherAppliedCents: record.allocation.voucherCents } : readPersistedReceipt(uid, transactionId)
  }
  return readPersistedReceipt(uid, transactionId)
}
/** Reads the authenticated owner's persisted receipt and its historical points balance regardless of payment simulation mode. Older receipts use their purchase point event. Missing records return null and receipt retrieval errors propagate. Unavailable historical balances never prevent receipt display. */
export async function readPersistedReceipt(uid: string, transactionId: string): Promise<DigitalReceipt | null> {
  requireOwner(uid)
  if (!db) throw new Error('Firebase is unavailable.')
  const snapshot = await getDoc(doc(db, 'users', uid, 'receipts', transactionId))
  if (!snapshot.exists()) return null
  const receipt = { ...snapshot.data(), transactionId: snapshot.id, at: timestampMs(snapshot.data().at) } as DigitalReceipt
  if (receipt.pointsBalanceBefore === undefined || receipt.pointsBalanceAfter === undefined) {
    try {
      const event = await getDoc(doc(db, 'users', uid, 'pointEvents', transactionId))
      const after = event.data()?.balanceAfter
      if (event.exists() && Number.isSafeInteger(after) && Number.isSafeInteger(receipt.pointsEarned) && after >= receipt.pointsEarned && receipt.pointsEarned >= 0) {
        receipt.pointsBalanceBefore = after - receipt.pointsEarned
        receipt.pointsBalanceAfter = after
      }
    } catch { /* A missing historical balance must not hide a committed receipt. */ }
  }
  return receipt
}
