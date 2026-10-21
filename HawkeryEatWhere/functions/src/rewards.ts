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
import { getFirestore, Timestamp, type DocumentReference } from 'firebase-admin/firestore'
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
import { CATALOGUE } from '../../src/features/rewards/rewardsData'

if (!getApps().length) initializeApp()
const db = getFirestore()

const DAY_MS = 86_400_000
const REQUEST_ID = /^[a-zA-Z0-9_-]{1,128}$/

const fail = <T>(kind: OperationError['kind']): OperationResult<T> => ({ ok: false, error: { kind } })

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
  const reward = CATALOGUE.find((r) => r.id === input.payload?.rewardId)
  if (!reward || !reward.available || input.payload.costPoints !== reward.costPoints) return fail('validation')

  const owner = db.collection('users').doc(uid!)
  const marker = owner.collection('rewardCommits').doc(input.requestId)
  const pointsRef = owner.collection('loyalty').doc('points')
  const voucherRef = owner.collection('vouchers').doc()
  try {
    return await db.runTransaction(async (tx) => {
      const prior = await tx.get(marker)
      if (prior.exists) return { ok: true, result: prior.data()!.result as RedeemRewardResult }
      const balance = (await tx.get(pointsRef)).data()?.pointsBalance ?? 0
      if (!isPoints(balance)) return fail<RedeemRewardResult>('internal')
      if (balance < reward.costPoints) return fail<RedeemRewardResult>('conflict')

      const now = Timestamp.now()
      const pointsBalance = balance - reward.costPoints
      const result: RedeemRewardResult = { voucherId: voucherRef.id, pointsBalance }
      tx.set(pointsRef, { pointsBalance, simulated: true }, { merge: true })
      tx.set(owner.collection('pointEvents').doc(voucherRef.id), {
        points: -reward.costPoints,
        reason: `Redeemed ${reward.title}`,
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
      const balance = (await tx.get(pointsRef)).data()?.pointsBalance ?? 0
      if (!isPoints(balance)) return fail<PointsResult>('internal')
      if (balance + delta < 0) return fail<PointsResult>('conflict')

      const result: PointsResult = { pointsBalance: balance + delta }
      tx.set(pointsRef, { pointsBalance: result.pointsBalance, simulated: true }, { merge: true })
      tx.set(owner.collection('pointEvents').doc(`pc_${requestId}`), {
        points: delta,
        reason,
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

export const redeemReward = onCall<CommitInput<RedeemRewardPayload>>((req) => redeemRewardForUser(req.auth?.uid, req.data))
export const deductPoints = onCall<CommitInput<DeductPointsPayload>>((req) => deductPointsForUser(req.auth?.uid, req.data))
export const awardPoints = onCall<CommitInput<AwardPointsPayload>>((req) => awardPointsForUser(req.auth?.uid, req.data))
