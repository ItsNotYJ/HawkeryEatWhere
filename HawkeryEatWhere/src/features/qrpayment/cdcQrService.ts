import { doc, onSnapshot } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { auth, firebaseApp } from '../../lib/firebase'
import { db } from '../../lib/firestore'
import { requireOwner, usesRealPayments } from './cdcWalletService'
import type { OperationResult, PurchaseResult } from '../../contract/featureInterfaces'
import type { CdcCategory, CdcQrPayment, CdcQrPreview } from './cdcQrPayload'

async function call<T>(name: string, data: unknown): Promise<T> {
  if (!usesRealPayments || !firebaseApp) throw new Error('Merchant CDC payments require the deployed Firebase Functions.')
  try { return (await httpsCallable<unknown, T>(getFunctions(firebaseApp), name)(data)).data }
  catch (error) {
    const code = (error as { code?: string }).code
    throw new Error(code === 'functions/permission-denied' ? 'This account does not have merchant access.'
      : code === 'functions/failed-precondition' || code === 'functions/not-found' ? 'This QR code or CDC balance is no longer available. Generate a new code.'
      : 'CDC payment could not be checked. Please retry.')
  }
}

/** Checks the current token for the dedicated admin claim. The backend independently enforces the same permission. */
export async function hasMerchantAccess(): Promise<boolean> {
  const user = auth?.currentUser
  if (!usesRealPayments || user?.email !== 'admin@email.com') return false
  return (await user.getIdTokenResult()).claims.cdcMerchant === true
}
/** Creates a short lived server authorization for exact cents and category. Throws when the current balance cannot cover it. */
export function createCdcQr(amountCents: number, category: CdcCategory): Promise<CdcQrPayment> {
  return call('createCdcQr', { amountCents, category })
}
/** Cancels the owner pending or scanned token. Completion already committed by a merchant is preserved. Network errors propagate. */
export function cancelCdcQr(token: string): Promise<null> { return call('cancelCdcQr', { token }) }
/** Watches server confirmed owner authorization updates. Cached older codes are ignored, errors require reconnection before showing a code again. */
export function watchCdcQr(uid: string, onPayment: (payment: CdcQrPayment) => void, onError: () => void): () => void {
  requireOwner(uid)
  if (!db || !usesRealPayments) throw new Error('Firebase payments are unavailable.')
  // A new listener can receive the previous code from cache before the server confirms its replacement.
  return onSnapshot(doc(db, 'users', uid, 'cdcQrPayments', 'active'), { includeMetadataChanges: true }, snapshot => {
    if (!snapshot.metadata.fromCache && snapshot.exists()) onPayment(snapshot.data() as CdcQrPayment)
  }, onError)
}
/** Marks the authorization as scanned and retrieves a merchant preview without exposing customer account data. Throws for invalid or expired tokens and unauthorized accounts. */
export function inspectCdcQr(token: string): Promise<CdcQrPreview> { return call('inspectCdcQr', { token }) }
/** Confirms a merchant redemption with a stable server request identity. Retry returns the prior result without charging twice. */
export async function redeemCdcQr(token: string): Promise<PurchaseResult> {
  const result = await call<OperationResult<PurchaseResult>>('redeemCdcQr', { token })
  if (!result.ok) throw new Error('Payment was not completed. The QR code or wallet balance may have changed. Retry to check.')
  return result.result
}
