import { randomBytes } from 'node:crypto'
import { getFirestore } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { requireMerchant } from './cdcQr'
import { commitPurchase } from './qrpayment'
import { trailsPurchaseHook } from './advanceChallengeTrailProgress'
import { CATALOGUE } from '../../src/features/rewards/rewardsData'
import { merchantSeed } from '../../src/features/qrpayment/merchantSeed'

const db = getFirestore()
// shortcut: simulated supermarket brands share merchant m1, add merchant onboarding when stores require separate accounts.
const tokenRef = (token: unknown) => {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw new HttpsError('invalid-argument', 'Invalid voucher QR.')
  return db.doc(`voucherQrTokens/${token}`)
}
const available = (voucher: FirebaseFirestore.DocumentData | undefined) => voucher && !voucher.used
  && Number.isSafeInteger(voucher.valueCents) && voucher.valueCents > 0
  && voucher.expiry?.toMillis() > Date.now()
  && CATALOGUE.some(reward => reward.id === voucher.rewardId && reward.category === 'Supermarket')

/** Authorizes the owner supermarket voucher for three minutes. Used, expired and non supermarket vouchers are rejected. */
export const createVoucherQr = onCall(async request => {
  const uid = request.auth?.uid
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in to continue.')
  const id = request.data?.voucherId
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new HttpsError('invalid-argument', 'Invalid voucher.')
  const ref = db.doc(`users/${uid}/vouchers/${id}`)
  return db.runTransaction(async transaction => {
    const voucher = (await transaction.get(ref)).data()
    if (!available(voucher)) throw new HttpsError('failed-precondition', 'Voucher is unavailable.')
    const token = randomBytes(32).toString('hex')
    const expiresAt = Date.now() + 180_000
    transaction.create(tokenRef(token), { uid, voucherId: id, expiresAt })
    transaction.update(ref, { qrToken: token, qrExpiresAt: expiresAt, qrStatus: 'pending' })
    return { token, expiresAt, amountCents: voucher!.valueCents, title: voucher!.title }
  })
})

/** Cancels only the owner matching code. Already used vouchers and replacement codes remain unchanged. */
export const cancelVoucherQr = onCall(async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to continue.')
  const token = request.data?.token
  const payment = (await tokenRef(token).get()).data()
  if (!payment || payment.uid !== request.auth.uid) throw new HttpsError('permission-denied', 'Voucher access denied.')
  const ref = db.doc(`users/${payment.uid}/vouchers/${payment.voucherId}`)
  await db.runTransaction(async transaction => {
    const voucher = (await transaction.get(ref)).data()
    if (voucher && voucher.qrToken === token && !voucher.used) transaction.update(ref, { qrToken: null, qrStatus: 'cancelled' })
  })
  return null
})

/** Marks the code as scanned and shows only voucher value and title to an authorized supermarket merchant. Invalid, replaced and expired codes are rejected. */
export const inspectVoucherQr = onCall(async request => {
  await requireMerchant(request)
  const token = request.data?.token
  const payment = (await tokenRef(token).get()).data()
  if (!payment) throw new HttpsError('not-found', 'Voucher QR is unavailable.')
  const voucher = await db.runTransaction(async transaction => {
    const ref = db.doc(`users/${payment.uid}/vouchers/${payment.voucherId}`)
    const voucher = (await transaction.get(ref)).data()
    if (!available(voucher) || voucher?.qrToken !== token || voucher?.qrStatus === 'failed' || payment.expiresAt <= Date.now()) throw new HttpsError('failed-precondition', 'Voucher QR is unavailable.')
    transaction.update(ref, { qrStatus: 'scanned' })
    return voucher
  })
  return { amountCents: voucher!.valueCents, title: voucher!.title, merchantName: merchantSeed.find(merchant => merchant.id === 'm1')!.name }
})

/** Consumes the authorized voucher once with its purchase, receipt and points. Stable token retries return the original result. */
export const redeemVoucherQr = onCall(async request => {
  await requireMerchant(request)
  const ref = tokenRef(request.data?.token)
  const payment = (await ref.get()).data()
  if (!payment) throw new HttpsError('not-found', 'Voucher QR is unavailable.')
  const voucherRef = db.doc(`users/${payment.uid}/vouchers/${payment.voucherId}`)
  const voucher = (await voucherRef.get()).data()
  if (!voucher) throw new HttpsError('not-found', 'Voucher is unavailable.')
  const outcome = await commitPurchase(payment.uid, {
    requestId: `voucherqr_${ref.id}`,
    payload: { merchantId: 'm1', amountCents: voucher.valueCents, voucherId: payment.voucherId,
      allocation: { generalCents: 0, supermarketCents: 0, voucherCents: voucher.valueCents, otherCents: 0, cashCents: 0 } },
  }, async (transaction, uid, purchase, transactionId) => {
    const current = (await transaction.get(voucherRef)).data()
    if (current?.qrToken !== ref.id || current.qrStatus === 'failed' || payment.expiresAt <= Date.now()) throw new HttpsError('failed-precondition', 'Voucher QR is unavailable.')
    // A voucher purchase also advances trail, challenge and streak progress in the same commit.
    return trailsPurchaseHook(transaction, uid, purchase, transactionId)
  }, 'Supermarket')
  // A concurrent successful commit must win over a failure notification.
  if (!outcome.ok && ['conflict', 'validation'].includes(outcome.error.kind)) {
    await db.runTransaction(async transaction => {
      const [state, committed] = await Promise.all([transaction.get(voucherRef), transaction.get(db.doc(`users/${payment.uid}/purchaseCommits/voucherqr_${ref.id}`))])
      const current = state.data()
      if (!committed.exists && current?.qrToken === ref.id && !current.used) transaction.update(voucherRef, { qrStatus: 'failed' })
    })
  }
  return outcome
})
