// functions/src/rewards.ts
// Trusted Hawker Points and reward redemption logic (FR-HP, FR-RWD, UC-33).
// Every change to the points balance, the point history or the reward vouchers runs
// inside one Firestore transaction, so all records update together or none do. Each
// commit stores its result under the caller request id, so a replay returns the first
// result and changes nothing. All points and vouchers are simulated.
//
// Record layout under users/{uid}, shared with the QR payment Function.
// loyalty/points holds pointsBalance.
// pointEvents/{id} holds one signed points change with its reason.
// vouchers/{voucherId} holds one issued reward voucher. valueCents, used and expiry
// are the fields the purchase Function reads when a voucher is applied.
// rewardCommits/{requestId} and pointCommits/{requestId} hold idempotency markers.

import { getApps, initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp, type DocumentReference, type Firestore, type Transaction } from 'firebase-admin/firestore'
import { onCall } from 'firebase-functions/v2/https'
import type {
  AwardPointsPayload,
  CommitInput,
  DeductPointsPayload,
  OperationError,
  OperationResult,
  PointsResult,
  RedeemRewardPayload,
  RedeemRewardResult,
} from '../../src/contract/featureInterfaces'
import { prepareMembershipPerks } from './membership'
import { CATALOGUE } from '../../src/features/rewards/rewardsData'

if (!getApps().length) initializeApp()
const db = getFirestore()

const DAY_MS = 86_400_000
// The application year follows Singapore local time.
const singaporeYear = (date: Date) => new Date(date.getTime() + 8 * 60 * 60 * 1000).getUTCFullYear()
const REQUEST_ID = /^[a-zA-Z0-9_-]{1,128}$/

const fail = <T>(kind: OperationError['kind']): OperationResult<T> => ({ ok: false, error: { kind } })

/**
 * Credits one or more trusted bonus awards inside the caller's transaction.
 * It reads points and membership eligibility, so call it after every other read and only once per commit.
 * Each award gets its own pointEvents entry keyed by the request ID and its position.
 * Invalid amounts or reasons throw, which aborts the whole transaction.
 */
export async function awardPointsInTransaction(
  tx: Transaction,
  firestore: Firestore,
  uid: string,
  input: { awards: { points: number, reason: string }[], requestId: string },
): Promise<void> {
  if (input.awards.some((award) => !isPoints(award.points) || award.points === 0 || !isReason(award.reason))) {
    throw new Error('Invalid trusted points award.')
  }
  const total = input.awards.reduce((sum, award) => sum + award.points, 0)
  if (total === 0) return

  const owner = firestore.collection('users').doc(uid)
  const pointsRef = owner.collection('loyalty').doc('points')
  const pointsData = (await tx.get(pointsRef)).data()
  const year = singaporeYear(new Date())
  const balance = pointsData?.year && pointsData.year !== year ? 0 : pointsData?.pointsBalance ?? 0
  if (!isPoints(balance)) throw new Error('Points balance is invalid.')

  const pointsEarnedYear = pointsData?.year === year
    ? pointsData.pointsEarnedYear ?? 0
    : pointsData?.year
      ? 0
      : balance
  const membership = await prepareMembershipPerks(tx, firestore, uid, total)
  membership.apply()
  tx.set(pointsRef, {
    pointsBalance: balance + total,
    pointsEarnedYear: pointsEarnedYear + total,
    year,
    simulated: true,
  }, { merge: true })
  input.awards.forEach((award, index) => {
    tx.set(owner.collection('pointEvents').doc(`progress_${input.requestId}_${index}`), {
      points: award.points,
      reason: award.reason,
      at: Timestamp.now(),
      simulated: true,
    })
  })
}

// Checks the shared commit envelope. Returns an error result, or null when the
// caller is signed in and the request id is usable as a document id.
function checkEnvelope<T>(uid: string | undefined, input: CommitInput<unknown> | undefined): OperationResult<T> | null {
  if (!uid) return fail('unauthenticated')
  if (!input || typeof input.requestId !== 'string' || !input.requestId.trim()) return fail('missing_request_id')
  if (!REQUEST_ID.test(input.requestId)) return fail('validation')
  return null
}

function isPoints(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0
}

function isReason(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 120
}

/**
 * Redeems one catalogue reward for the signed in user (UC-33).
 * Input is the request id and the reward id with the cost the user was shown.
 * The reward and its cost are checked against the server catalogue, so a client
 * cannot choose its own price. On success the points are deducted, a point event
 * and a reward voucher are written, and the voucher id and new balance are returned.
 * Errors are unauthenticated, missing_request_id, validation for an unknown,
 * unavailable or mispriced reward, conflict for too few points, and internal when
 * the transaction fails. On any error no record changes.
 */
export async function redeemRewardForUser(
  uid: string | undefined,
  input: CommitInput<RedeemRewardPayload>,
): Promise<OperationResult<RedeemRewardResult>> {
  const envelopeError = checkEnvelope<RedeemRewardResult>(uid, input)
  if (envelopeError) return envelopeError

  const owner = db.collection('users').doc(uid!)
  const marker = owner.collection('rewardCommits').doc(input.requestId)
  const pointsRef = owner.collection('loyalty').doc('points')
  const voucherRef = owner.collection('vouchers').doc()
  try {
    return await db.runTransaction(async (tx) => {
      const prior = await tx.get(marker)
      if (prior.exists) return { ok: true, result: prior.data()!.result as RedeemRewardResult }
      const reward = CATALOGUE.find((r) => r.id === input.payload?.rewardId)
      if (!reward || !reward.available || input.payload.costPoints !== reward.costPoints) return fail<RedeemRewardResult>('validation')
      const pointsData = (await tx.get(pointsRef)).data()
      const year = singaporeYear(new Date())
      const balance = pointsData?.year && pointsData.year !== year ? 0 : pointsData?.pointsBalance ?? 0
      if (!isPoints(balance)) return fail<RedeemRewardResult>('internal')
      if (balance < reward.costPoints) return fail<RedeemRewardResult>('conflict')

      const now = Timestamp.now()
      const pointsBalance = balance - reward.costPoints
      const result: RedeemRewardResult = { voucherId: voucherRef.id, pointsBalance }
      tx.set(pointsRef, { pointsBalance, year, pointsEarnedYear: pointsData?.year === year ? pointsData.pointsEarnedYear ?? 0 : pointsData?.year ? 0 : balance, simulated: true }, { merge: true })
      tx.set(owner.collection('pointEvents').doc(voucherRef.id), {
        points: -reward.costPoints,
        reason: `Redeemed ${reward.title}`,
        source: { kind: 'voucher', id: voucherRef.id },
        balanceAfter: pointsBalance,
        at: now,
        simulated: true,
      })
      tx.set(voucherRef, {
        voucherId: voucherRef.id,
        rewardId: reward.id,
        title: reward.title,
        costPoints: reward.costPoints,
        valueCents: reward.faceValueCents ?? 0,
        used: false,
        issuedAt: now,
        expiry: Timestamp.fromMillis(now.toMillis() + reward.validityDays * DAY_MS),
        simulated: true,
      })
      tx.set(marker, { result })
      return { ok: true, result }
    })
  } catch {
    return fail('internal')
  }
}

// Applies a signed points change in one transaction with its point event and marker.
async function changePoints(
  uid: string,
  requestId: string,
  delta: number,
  reason: string,
): Promise<OperationResult<PointsResult>> {
  const owner = db.collection('users').doc(uid)
  const marker: DocumentReference = owner.collection('pointCommits').doc(requestId)
  const pointsRef = owner.collection('loyalty').doc('points')
  try {
    return await db.runTransaction(async (tx) => {
      const prior = await tx.get(marker)
      if (prior.exists) return { ok: true, result: prior.data()!.result as PointsResult }
      const pointsData = (await tx.get(pointsRef)).data()
      const year = singaporeYear(new Date())
      const balance = pointsData?.year && pointsData.year !== year ? 0 : pointsData?.pointsBalance ?? 0
      if (!isPoints(balance)) return fail<PointsResult>('internal')
      if (balance + delta < 0) return fail<PointsResult>('conflict')

      const result: PointsResult = { pointsBalance: balance + delta }
      tx.set(pointsRef, { pointsBalance: result.pointsBalance, year, pointsEarnedYear: (pointsData?.year === year ? pointsData.pointsEarnedYear ?? 0 : pointsData?.year ? 0 : balance) + Math.max(delta, 0), simulated: true }, { merge: true })
      tx.set(owner.collection('pointEvents').doc(`pc_${requestId}`), {
        points: delta,
        reason,
        balanceAfter: result.pointsBalance,
        at: Timestamp.now(),
        simulated: true,
      })
      tx.set(marker, { result })
      return { ok: true, result }
    })
  } catch {
    return fail('internal')
  }
}

/**
 * Deducts Hawker Points from the signed in user. Input is the request id, a whole
 * non negative number of points and a reason. Returns the new balance. Errors are
 * unauthenticated, missing_request_id, validation for a bad amount or reason,
 * conflict when the balance would go below zero, and internal.
 */
export async function deductPointsForUser(
  uid: string | undefined,
  input: CommitInput<DeductPointsPayload>,
): Promise<OperationResult<PointsResult>> {
  const envelopeError = checkEnvelope<PointsResult>(uid, input)
  if (envelopeError) return envelopeError
  const { points, reason } = input.payload ?? ({} as DeductPointsPayload)
  if (!isPoints(points) || !isReason(reason)) return fail('validation')
  return changePoints(uid!, input.requestId, -points, reason)
}

/**
 * Handles an awardPoints call made directly by a client. It always refuses with
 * validation after the envelope checks, so a replay returns the same result.
 * ponytail: a client must never choose how many points it earns (AGENTS.md, FR-HP),
 * so this callable awards nothing. Points are earned inside trusted Functions, for
 * example the purchase commit, which derive the amount on the server. Upgrade trigger,
 * when another Function such as a trail check in needs to award points, export
 * changePoints and call it there with an amount computed on the server.
 */
export async function awardPointsForUser(
  uid: string | undefined,
  input: CommitInput<AwardPointsPayload>,
): Promise<OperationResult<PointsResult>> {
  return checkEnvelope<PointsResult>(uid, input) ?? fail('validation')
}

/** Creates a zero points record once for the authenticated user. Existing balances stay unchanged. */
export async function initializePointsForUser(uid: string | undefined): Promise<OperationResult<PointsResult>> {
  if (!uid) return fail('unauthenticated')
  const ref = db.collection('users').doc(uid).collection('loyalty').doc('points')
  try {
    return await db.runTransaction(async (tx) => {
      const existing = await tx.get(ref)
      if (existing.exists) {
        const pointsBalance = existing.data()?.pointsBalance
        return isPoints(pointsBalance) ? { ok: true, result: { pointsBalance } } : fail('internal')
      }
      tx.create(ref, { pointsBalance: 0, pointsEarnedYear: 0, year: singaporeYear(new Date()), simulated: true })
      return { ok: true, result: { pointsBalance: 0 } }
    })
  } catch {
    return fail('internal')
  }
}

export const initializePoints = onCall((req) => initializePointsForUser(req.auth?.uid))

export const redeemReward = onCall<CommitInput<RedeemRewardPayload>>((req) => redeemRewardForUser(req.auth?.uid, req.data))
export const deductPoints = onCall<CommitInput<DeductPointsPayload>>((req) => deductPointsForUser(req.auth?.uid, req.data))
export const awardPoints = onCall<CommitInput<AwardPointsPayload>>((req) => awardPointsForUser(req.auth?.uid, req.data))

/** Advances verified purchase streak and badges once per committed purchase. */
export async function recordDiningActivityForUser(uid: string | undefined, transactionId: string | undefined) {
  if (!uid) return fail('unauthenticated')
  if (!transactionId || !REQUEST_ID.test(transactionId)) return fail('validation')
  const owner = db.collection('users').doc(uid)
  const purchaseRef = owner.collection('transactions').doc(transactionId)
  const marker = owner.collection('diningCommits').doc(transactionId)
  const streakRef = owner.collection('progress').doc('streak')
  try {
    return await db.runTransaction(async (tx) => {
      const [purchase, prior, saved] = await Promise.all([tx.get(purchaseRef), tx.get(marker), tx.get(streakRef)])
      if (!purchase.exists) return fail('validation')
      if (prior.exists) return { ok: true, result: prior.data()!.result }
      const at = purchase.data()?.at as Timestamp | undefined
      if (!at || typeof at.toDate !== 'function') return fail('validation')
      const day = new Date(at.toMillis() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
      const lastDay = saved.data()?.lastDay as string | undefined
      if (lastDay && day <= lastDay) return fail('validation')
      const previous = lastDay ? Date.parse(lastDay) : 0
      const consecutive = previous && Date.parse(day) - previous === DAY_MS
      const current = consecutive ? (saved.data()?.current ?? 0) + 1 : 1
      const best = Math.max(current, saved.data()?.best ?? 0)
      const result = { current, best }
      tx.set(streakRef, { ...result, lastDay: day, updatedAt: Timestamp.now() })
      tx.set(owner.collection('badges').doc('b_first_bite'), { earnedAt: at }, { merge: true })
      if (current >= 30) tx.set(owner.collection('badges').doc('b_regular'), { earnedAt: at }, { merge: true })
      tx.set(marker, { result })
      return { ok: true, result }
    })
  } catch {
    return fail('internal')
  }
}

export const recordDiningActivity = onCall<{ transactionId: string }>((req) =>
  recordDiningActivityForUser(req.auth?.uid, req.data?.transactionId))

/** Reconciles free annual tier vouchers for the authenticated owner and returns annual earned points. Repeated calls preserve all existing vouchers. Errors return unauthenticated or internal. */
export async function syncMembershipPerksForUser(uid: string | undefined): Promise<OperationResult<{ pointsEarnedYear: number }>> {
  if (!uid) return fail('unauthenticated')
  try {
    const pointsEarnedYear = await db.runTransaction(async tx => {
      const membership = await prepareMembershipPerks(tx, db, uid)
      membership.apply()
      return membership.earned
    })
    return { ok: true, result: { pointsEarnedYear } }
  } catch { return fail('internal') }
}

export const syncMembershipPerks = onCall(req => syncMembershipPerksForUser(req.auth?.uid))
