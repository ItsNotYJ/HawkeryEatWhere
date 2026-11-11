import { getApps, initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp, type Transaction } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import type { CommitInput, OperationError, OperationResult, PurchasePayload, PurchaseResult } from '../../src/contract/featureInterfaces'
import { prepareMembershipPerks } from './membership'
import { CATALOGUE, tierFor, type RewardCategory } from '../../src/features/rewards/rewardsData'
import { merchantSeed } from '../../src/features/qrpayment/merchantSeed'
import { POINTS_PER_SGD, TRANSACTION_LIMIT_CENTS, validateAllocation, applyCashback } from '../../src/features/qrpayment/money'
import { trailsPurchaseHook } from './advanceChallengeTrailProgress'
if (!getApps().length) initializeApp()
const db = getFirestore()
const error = <T>(kind: OperationError['kind']): OperationResult<T> => ({ ok: false, error: { kind } })
// ponytail, fixed simulated seed values. Replace with managed configuration when household scenarios expand.
const walletSeed = { generalCents: 30_000, supermarketCents: 30_000 }

// The hook reads first and applies its writes in this transaction. bonusPoints joins the purchase points write.
export type PurchaseProgressHook = (transaction: Transaction, uid: string, payload: PurchasePayload, transactionId: string) => Promise<{ apply: () => void; progressId?: string; bonusPoints?: number }>
const noProgress: PurchaseProgressHook = async () => ({ apply: () => {} })

/** Commits an authenticated simulated purchase atomically. Invalid inputs and failed writes return typed errors. Purchases are capped internally and points use the shared earning rate. The trusted voucher category defaults to General and only the authorized supermarket QR path supplies Supermarket. */
export async function commitPurchase(uid: string | undefined, input: CommitInput<PurchasePayload>, progressHook: PurchaseProgressHook = noProgress, voucherCategory: RewardCategory = 'General'): Promise<OperationResult<PurchaseResult>> {
  if (!uid) return error('unauthenticated')
  if (!input || typeof input.requestId !== 'string' || !input.requestId.trim()) return error('missing_request_id')
  if (input.requestId.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(input.requestId)) return error('validation')
  const owner = db.collection('users').doc(uid)
  const marker = owner.collection('purchaseCommits').doc(input.requestId)
  const transactionRef = owner.collection('transactions').doc()
  try {
    return await db.runTransaction(async transaction => {
      const prior = await transaction.get(marker)
      if (prior.exists) return { ok: true, result: prior.data()!.result as PurchaseResult }
      const p = input.payload
      const merchant = merchantSeed.find(m => m.id === p?.merchantId)
      const limit = p?.transactionLimitCents ?? TRANSACTION_LIMIT_CENTS
      if (!p || !merchant || !Number.isSafeInteger(limit) || limit <= 0 || limit > 9_999_999 || !Number.isSafeInteger(p.amountCents) || p.amountCents <= 0 || (p.cashbackCents !== undefined && (!Number.isSafeInteger(p.cashbackCents) || p.cashbackCents < 0 || p.cashbackCents >= p.amountCents)) || !validateAllocation(p.amountCents - (p.cashbackCents ?? 0), p.allocation) || p.amountCents > Math.min(limit, TRANSACTION_LIMIT_CENTS) || (!merchant.isSupermarket && p.allocation.supermarketCents > 0) || Boolean(p.voucherId) !== (p.allocation.voucherCents > 0) || (p.voucherId && !/^[a-zA-Z0-9_-]{1,128}$/.test(p.voucherId))) return error<PurchaseResult>('validation')
      const walletRef = owner.collection('wallet').doc('cdc')
      const pointsRef = owner.collection('loyalty').doc('points')
      const walletSnapshot = await transaction.get(walletRef)
      const pointsSnapshot = await transaction.get(pointsRef)
      const voucherRef = p.voucherId ? owner.collection('vouchers').doc(p.voucherId) : null
      const voucherSnapshot = voucherRef ? await transaction.get(voucherRef) : null
      const now = Timestamp.now()
      const wallet = walletSnapshot.data()
      const general = wallet?.generalCents ?? 0
      const supermarket = wallet?.supermarketCents ?? 0
      const membership = await prepareMembershipPerks(transaction, db, uid, 0, now)
      const tier = tierFor(membership.earned).current
      const cashbackCents = Math.floor((p.amountCents - p.allocation.voucherCents) * tier.cashbackPercent / 100)
      if (p.cashbackCents !== undefined && p.cashbackCents !== cashbackCents) return error<PurchaseResult>('conflict')
      const allocation = p.cashbackCents === undefined ? applyCashback(p.allocation, cashbackCents) : p.allocation
      const paidCents = p.amountCents - cashbackCents
      const { generalCents, supermarketCents, voucherCents } = allocation
      if (generalCents + supermarketCents > 0 && wallet?.linked === false) return error<PurchaseResult>('conflict')
      if (!Number.isSafeInteger(general) || !Number.isSafeInteger(supermarket) || general < generalCents || supermarket < supermarketCents || (generalCents > 0 && (!wallet?.generalExpiry || wallet.generalExpiry.toMillis() <= now.toMillis())) || (supermarketCents > 0 && (!wallet?.supermarketExpiry || wallet.supermarketExpiry.toMillis() <= now.toMillis()))) return error<PurchaseResult>('conflict')
      const voucher = voucherSnapshot?.data()
      if (voucherRef && (!voucher || voucher.used || !Number.isSafeInteger(voucher.valueCents) || voucher.valueCents <= 0 || voucherCents !== Math.min(voucher.valueCents, p.amountCents) || !CATALOGUE.some(reward => reward.id === voucher.rewardId && reward.category === voucherCategory) || (voucherCategory === 'Supermarket' && !merchant.isSupermarket) || (!voucher.expiry || voucher.expiry.toMillis() <= now.toMillis()))) return error<PurchaseResult>('conflict')
      const progress = await progressHook(transaction, uid, p, transactionRef.id)
      const pointsEarned = Math.floor(paidCents * POINTS_PER_SGD / 100)
      const bonusPoints = progress.bonusPoints ?? 0
      const pointsData = pointsSnapshot.data()
      const pointsBalance = pointsData?.year && pointsData.year !== membership.year ? 0 : pointsData?.pointsBalance ?? 0
      if (!Number.isSafeInteger(pointsBalance) || pointsBalance < 0) return error<PurchaseResult>('conflict')
      const record = { transactionId: transactionRef.id, merchantId: merchant.id, merchantName: merchant.name, stallNumber: merchant.stallNumber, centreId: merchant.centreId, amountCents: paidCents, originalAmountCents: p.amountCents, allocation, pointsEarned, cashbackCents, cashbackPercent: tier.cashbackPercent, membershipTier: tier.name, at: now, simulated: true, ...(p.voucherId ? { voucherId: p.voucherId } : {}) }
      if (generalCents + supermarketCents > 0) {
        transaction.update(walletRef, { generalCents: general - generalCents, supermarketCents: supermarket - supermarketCents })
        transaction.set(owner.collection('walletEvents').doc(transactionRef.id), { kind: 'deduction', generalDeltaCents: -generalCents, supermarketDeltaCents: -supermarketCents, reason: transactionRef.id, at: now })
      }
      transaction.set(transactionRef, record)
      // Trail or challenge bonus points from the progress hook land in the same points write.
      transaction.set(owner.collection('receipts').doc(transactionRef.id), { ...record, cdcAppliedCents: generalCents + supermarketCents, voucherAppliedCents: voucherCents, pointsBalanceBefore: pointsBalance, pointsBalanceAfter: pointsBalance + pointsEarned + bonusPoints })
      transaction.set(pointsRef, { pointsBalance: pointsBalance + pointsEarned + bonusPoints, pointsEarnedYear: membership.earned + pointsEarned + bonusPoints, year: membership.year, simulated: true }, { merge: true })
      transaction.set(owner.collection('pointEvents').doc(transactionRef.id), { points: pointsEarned, reason: `Purchase at ${merchant.name}`, source: { kind: 'purchase', id: transactionRef.id }, balanceAfter: pointsBalance + pointsEarned, at: now, simulated: true })
      if (voucherRef) transaction.update(voucherRef, { used: true, usedAt: now, transactionId: transactionRef.id })
      membership.apply(pointsEarned + bonusPoints)
      progress.apply()
      const result: PurchaseResult = { transactionId: transactionRef.id, pointsEarned, walletBalanceCents: general + supermarket - generalCents - supermarketCents, ...(p.voucherId ? { voucherId: p.voucherId } : {}), ...(progress.progressId ? { progressId: progress.progressId } : {}) }
      transaction.set(marker, { result })
      return { ok: true, result }
    })
  } catch (reason) { return error(reason instanceof HttpsError && reason.code === 'failed-precondition' ? 'conflict' : 'internal') }
}

export const commitSimulatedPurchase = onCall<CommitInput<PurchasePayload>>(request => {
  if (typeof request.data?.requestId === 'string' && (request.data.requestId.startsWith('cdcqr_') || request.data.requestId.startsWith('voucherqr_'))) return error('validation')
  return commitPurchase(request.auth?.uid, request.data, trailsPurchaseHook)
})

/** Links one simulated household once per authenticated owner, wallet and credit event are atomic. */
export const linkHouseholdWallet = onCall(async request => {
  const uid = request.auth?.uid
  if (!uid) return error('unauthenticated')
  try {
    return await db.runTransaction(async transaction => {
      const owner = db.collection('users').doc(uid)
      const walletRef = owner.collection('wallet').doc('cdc')
      const existing = await transaction.get(walletRef)
      if (existing.exists) {
        transaction.update(walletRef, { linked: true })
        return { ok: true, result: { ...existing.data(), linked: true } }
      }
      const at = Timestamp.now()
      const expiry = Timestamp.fromMillis(at.toMillis() + 365 * 86400000)
      const wallet = { ...walletSeed, generalExpiry: expiry, supermarketExpiry: expiry, householdId: `simulated-${uid}`, simulated: true, linked: true }
      transaction.set(walletRef, wallet)
      transaction.set(owner.collection('walletEvents').doc('link'), { kind: 'credit', generalDeltaCents: wallet.generalCents, supermarketDeltaCents: wallet.supermarketCents, reason: 'Simulated household linked', at })
      return { ok: true, result: wallet }
    })
  } catch { return error('internal') }
})

/** Disables the authenticated owner wallet without discarding balances or granting new vouchers on relinking. */
export const unlinkHouseholdWallet = onCall(async request => {
  const uid = request.auth?.uid
  if (!uid) return error('unauthenticated')
  try {
    const walletRef = db.collection('users').doc(uid).collection('wallet').doc('cdc')
    await db.runTransaction(async transaction => {
      const existing = await transaction.get(walletRef)
      const activeQrRef = db.doc(`users/${uid}/cdcQrPayments/active`)
      const activeQr = await transaction.get(activeQrRef)
      if (existing.exists) transaction.update(walletRef, { linked: false })
      if (['pending', 'scanned'].includes(activeQr.data()?.status)) transaction.update(activeQrRef, { status: 'cancelled' })
    })
    return { ok: true, result: null }
  } catch { return error('internal') }
})
