import { randomBytes } from 'node:crypto'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'
import { commitPurchase } from './qrpayment'
import { trailsPurchaseHook } from './advanceChallengeTrailProgress'
import { TRANSACTION_LIMIT_CENTS } from '../../src/features/qrpayment/money'
import { merchantSeed } from '../../src/features/qrpayment/merchantSeed'
import type { CdcCategory } from '../../src/features/qrpayment/cdcQrPayload'

const db = getFirestore()
const activeRef = (uid: string) => db.doc(`users/${uid}/cdcQrPayments/active`)
const tokenRef = (value: unknown) => {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) throw new HttpsError('invalid-argument', 'QR code is not recognised.')
  return db.doc(`cdcQrTokens/${value}`)
}

/** Checks a trusted claim and the current Auth account. A matching client supplied email never grants merchant access. */
export async function requireMerchant(request: CallableRequest) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to continue.')
  const user = await getAuth().getUser(request.auth.uid)
  if (user.disabled || user.email !== 'admin@email.com' || user.customClaims?.cdcMerchant !== true || request.auth.token.cdcMerchant !== true) {
    throw new HttpsError('permission-denied', 'Merchant access is required.')
  }
}

/** Authorizes one category and amount for one minute. The current owner wallet must cover the exact integer cents. */
export const createCdcQr = onCall(async request => {
  const uid = request.auth?.uid
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in to continue.')
  const { amountCents, category } = request.data ?? {}
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > TRANSACTION_LIMIT_CENTS || !['general', 'supermarket'].includes(category)) {
    throw new HttpsError('invalid-argument', 'Enter a valid CDC amount and category.')
  }
  const token = randomBytes(32).toString('hex')
  return db.runTransaction(async transaction => {
    const wallet = (await transaction.get(db.doc(`users/${uid}/wallet/cdc`))).data()
    const now = Timestamp.now()
    if (!wallet || wallet.linked === false || !Number.isSafeInteger(wallet[`${category}Cents`]) || wallet[`${category}Cents`] < amountCents || !wallet[`${category}Expiry`] || wallet[`${category}Expiry`].toMillis() <= now.toMillis()) {
      throw new HttpsError('failed-precondition', 'Your CDC balance is unavailable or insufficient. Check your wallet and try again.')
    }
    const expiresAt = now.toMillis() + 60_000
    transaction.create(tokenRef(token), { uid, amountCents, category, expiresAt })
    const payment = { token, amountCents, category, expiresAt, status: 'pending' }
    transaction.set(activeRef(uid), payment)
    return payment
  })
})

/** Cancels only the signed in owner current pending code. Already completed transactions remain intact. */
export const cancelCdcQr = onCall(async request => {
  const uid = request.auth?.uid
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in to continue.')
  const ref = activeRef(uid)
  tokenRef(request.data?.token)
  await db.runTransaction(async transaction => {
    const payment = (await transaction.get(ref)).data()
    if (payment && payment.token === request.data.token && ['pending', 'scanned'].includes(payment.status)) transaction.update(ref, { status: 'cancelled' })
  })
  return null
})

/** Marks the authorization as scanned and reveals only its amount and simulated merchant to the main admin. Expired and replaced codes are rejected. */
export const inspectCdcQr = onCall(async request => {
  await requireMerchant(request)
  const payment = (await tokenRef(request.data?.token).get()).data()
  if (!payment) throw new HttpsError('not-found', 'QR code is unavailable.')
  await db.runTransaction(async transaction => {
    const ref = activeRef(payment.uid)
    const active = (await transaction.get(ref)).data()
    if (!active || active.token !== request.data.token || !['pending', 'scanned'].includes(active.status) || payment.expiresAt <= Date.now()) {
      throw new HttpsError('failed-precondition', 'QR code has expired, changed or already been redeemed.')
    }
    transaction.update(ref, { status: 'scanned' })
  })
  // The prototype uses the existing simulated catalogue instead of merchant onboarding.
  const merchant = merchantSeed.find(m => m.id === (payment.category === 'supermarket' ? 'm1' : 'm2'))!
  return { amountCents: payment.amountCents, category: payment.category as CdcCategory, merchantName: merchant.name }
})

/** Redeems an owner authorized code once. Wallet, receipt, history, points and live completion status commit atomically. */
export const redeemCdcQr = onCall(async request => {
  await requireMerchant(request)
  const ref = tokenRef(request.data?.token)
  const payment = (await ref.get()).data()
  if (!payment) throw new HttpsError('not-found', 'QR code is unavailable.')
  const category = payment.category as CdcCategory
  const outcome = await commitPurchase(payment.uid, {
    requestId: `cdcqr_${ref.id}`,
    payload: {
      merchantId: category === 'supermarket' ? 'm1' : 'm2', amountCents: payment.amountCents,
      allocation: { generalCents: category === 'general' ? payment.amountCents : 0, supermarketCents: category === 'supermarket' ? payment.amountCents : 0, voucherCents: 0, otherCents: 0, cashCents: 0 },
    },
  }, async (transaction, uid, purchase, transactionId) => {
    const active = (await transaction.get(activeRef(uid))).data()
    if (active?.token !== ref.id || !['pending', 'scanned'].includes(active.status) || payment.expiresAt <= Date.now()) {
      throw new HttpsError('failed-precondition', 'QR code has expired, changed or already been redeemed.')
    }
    // A CDC QR purchase also advances trail, challenge and streak progress in the same commit.
    const progress = await trailsPurchaseHook(transaction, uid, purchase, transactionId)
    return {
      ...progress,
      apply: () => {
        transaction.update(activeRef(uid), { status: 'redeemed', transactionId })
        progress.apply()
      },
    }
  })
  // A concurrent successful commit must win over a failure notification.
  if (!outcome.ok && ['conflict', 'validation'].includes(outcome.error.kind)) {
    await db.runTransaction(async transaction => {
      const stateRef = activeRef(payment.uid)
      const [state, committed] = await Promise.all([transaction.get(stateRef), transaction.get(db.doc(`users/${payment.uid}/purchaseCommits/cdcqr_${ref.id}`))])
      const active = state.data()
      if (!committed.exists && active?.token === ref.id && ['pending', 'scanned'].includes(active.status)) transaction.update(stateRef, { status: 'failed' })
    })
  }
  return outcome
})
