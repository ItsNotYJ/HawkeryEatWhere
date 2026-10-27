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
/** Reads an owner receipt, null means absent. Retrieval errors propagate. */
export async function readReceipt(uid: string, transactionId: string): Promise<DigitalReceipt | null> {
  requireOwner(uid)
  if (!usesRealPayments) {
    const record = stubStore.get(uid)?.receipts.find(t => t.transactionId === transactionId) as PaymentTransaction | undefined
    return record ? { ...record, cdcAppliedCents: record.allocation.generalCents + record.allocation.supermarketCents, voucherAppliedCents: record.allocation.voucherCents } : null
  }
  return readPersistedReceipt(uid, transactionId)
}
/** Reads the authenticated owner's persisted receipt by identifier regardless of payment simulation mode. Missing records return null and access or retrieval errors propagate. */
export async function readPersistedReceipt(uid: string, transactionId: string): Promise<DigitalReceipt | null> {
  requireOwner(uid)
  if (!db) throw new Error('Firebase is unavailable.')
  const snapshot = await getDoc(doc(db, 'users', uid, 'receipts', transactionId))
  return snapshot.exists() ? { ...snapshot.data(), transactionId: snapshot.id, at: timestampMs(snapshot.data().at) } as DigitalReceipt : null
}
