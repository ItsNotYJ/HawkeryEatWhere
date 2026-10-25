import { doc, getDocFromServer, setDoc } from 'firebase/firestore'
import { db } from '../../lib/firestore'
import { requireOwner } from './cdcWalletService'
import { isPaymentMethod, type PaymentMethod } from './paymentMethods'

/** Reads the authenticated owner default method. Missing preferences return null. Invalid records and retrieval failures throw. */
export async function readDefaultPaymentMethod(uid: string): Promise<PaymentMethod | null> {
  requireOwner(uid)
  if (!db) throw new Error('Firebase is unavailable.')
  const snapshot = await getDocFromServer(doc(db, 'users', uid, 'preferences', 'payment'))
  if (!snapshot.exists()) return null
  const method: unknown = snapshot.data().defaultPaymentMethod
  if (!isPaymentMethod(method)) throw new Error('Saved payment method is invalid.')
  return method
}

/** Saves only the authenticated owner supported method choice. Invalid methods, unavailable Firebase and write failures throw. */
export async function saveDefaultPaymentMethod(uid: string, method: PaymentMethod): Promise<void> {
  requireOwner(uid)
  if (!isPaymentMethod(method)) throw new Error('Select a supported payment method.')
  if (!db) throw new Error('Firebase is unavailable.')
  await setDoc(doc(db, 'users', uid, 'preferences', 'payment'), { defaultPaymentMethod: method })
}
