import { collection, doc, getDocsFromServer, onSnapshot } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { firebaseApp } from '../../lib/firebase'
import { db } from '../../lib/firestore'
import { requireOwner, timestampMs } from '../qrpayment/cdcWalletService'
import { CATALOGUE, type WalletVoucher } from './rewardsData'
import type { VoucherQr, VoucherQrPreview } from './voucherQrPayload'
import type { OperationResult, PurchaseResult } from '../../contract/featureInterfaces'

/** Loads the owner available general vouchers from the server. Ownership and retrieval errors propagate. */
export async function loadGeneralVouchers(uid: string): Promise<WalletVoucher[]> {
  requireOwner(uid)
  if (!db) throw new Error('Firebase is unavailable.')
  const records = await getDocsFromServer(collection(db, 'users', uid, 'vouchers'))
  return records.docs.flatMap(record => {
    const value = record.data()
    if (value.used || !CATALOGUE.some(reward => reward.id === value.rewardId && reward.category === 'General')) return []
    const expiresAt = timestampMs(value.expiry)
    if (expiresAt <= Date.now() || !Number.isSafeInteger(value.valueCents) || value.valueCents <= 0) return []
    return [{ voucherId: record.id, rewardId: value.rewardId, title: value.title, costPoints: value.costPoints,
      faceValueCents: value.valueCents, issuedAt: timestampMs(value.issuedAt), expiresAt, status: 'available' as const }]
  })
}
async function call<T>(name: string, data: unknown): Promise<T> {
  if (!firebaseApp) throw new Error('Firebase is unavailable.')
  try { return (await httpsCallable<unknown, T>(getFunctions(firebaseApp), name)(data)).data }
  catch (error) {
    const code = (error as { code?: string }).code
    throw new Error(code === 'functions/permission-denied' ? 'This account does not have merchant access.'
      : code === 'functions/failed-precondition' || code === 'functions/not-found' ? 'This voucher QR is unavailable, expired or already used. Generate a new code.'
      : 'Voucher service is unavailable. Please retry.')
  }
}
/** Authorizes the signed in owner supermarket voucher for three minutes. Unavailable vouchers reject without consumption. */
export function createVoucherQr(voucherId: string): Promise<VoucherQr> { return call('createVoucherQr', { voucherId }) }
/** Cancels the owner matching code. Already consumed vouchers remain used. Errors propagate. */
export function cancelVoucherQr(token: string): Promise<null> { return call('cancelVoucherQr', { token }) }
/** Marks the code as scanned and retrieves a privacy limited preview for an authorized merchant. Invalid or expired codes reject. */
export function inspectVoucherQr(token: string): Promise<VoucherQrPreview> { return call('inspectVoucherQr', { token }) }
/** Confirms one simulated voucher purchase. Retrying the same token returns the original result without consuming again. */
export async function redeemVoucherQr(token: string): Promise<PurchaseResult> {
  const result = await call<OperationResult<PurchaseResult>>('redeemVoucherQr', { token })
  if (!result.ok) throw new Error('Voucher was not redeemed. It may have expired or already been used. Retry to check.')
  return result.result
}
/** Watches only server confirmed owner voucher state and the committed receipt identifier. Replaced codes and connection errors require a new authorization. */
export function watchVoucherQr(uid: string, voucherId: string, token: string, onState: (state: 'scanned' | 'redeemed' | 'replaced' | 'failed', transactionId?: string) => void, onError: () => void): () => void {
  requireOwner(uid)
  if (!db) throw new Error('Firebase is unavailable.')
  return onSnapshot(doc(db, 'users', uid, 'vouchers', voucherId), { includeMetadataChanges: true }, snapshot => {
    if (snapshot.metadata.fromCache) return
    const voucher = snapshot.data()
    if (voucher?.used) onState('redeemed', voucher.transactionId)
    else if (voucher?.qrToken !== token) onState('replaced')
    else if (voucher.qrStatus === 'scanned' || voucher.qrStatus === 'failed') onState(voucher.qrStatus)
  }, onError)
}
