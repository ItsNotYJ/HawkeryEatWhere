// advanceChallengeTrailProgress is the only writer for user trails, challenge progress,
// the dining streak, badges, and commit markers. Every step runs in one Firestore transaction,
// so a commit applies all of its records or none of them.
//
// Trust boundary: the client may send only the user-driven events accepted by parseClientEvent.
// Purchase and activity events come from trailsPurchaseHook, which runs inside scan-qr's own
// transaction and relies on that transaction's commit marker.

import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { Timestamp, getFirestore } from 'firebase-admin/firestore'
import type { DocumentData, DocumentReference, Firestore, SetOptions, Transaction } from 'firebase-admin/firestore'
import type { AdvanceProgressResult, OperationResult, ProgressEvent } from '../../src/contract/featureInterfaces'
import { merchantSeed, type Merchant } from '../../src/features/qrpayment/merchantSeed'
import { awardPointsInTransaction } from './rewards'
import type { PurchaseProgressHook } from './qrpayment'
import { evaluateChallenge } from '../../src/features/trails/evaluateChallenge'
import { reconcileTrail } from '../../src/features/trails/reconcileTrail'
import { resolvePurchaseStop } from '../../src/features/trails/resolvePurchaseStop'
import { STREAK_WINDOW_MS, streakTransition } from '../../src/features/trails/streakTransition'
import { parseChallenge, type Challenge } from '../../src/features/trails/challengeSeed'
import { TRAILS, type RewardSpec, type Trail } from '../../src/features/trails/trailSeed'
import { trailStopPoints } from '../../src/features/trails/trailRewards'

// Request ID cap from the spec. Only URL safe characters are accepted so the ID is safe in a document path.
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]+$/
const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/

type TrailStatus = 'active' | 'paused' | 'completed' | 'abandoned' | 'expired'
type ChallengeStatus = 'joined' | 'active' | 'completed' | 'expired' | 'abandoned'
type TransitionTarget = 'paused' | 'active' | 'abandoned'
type Reward = AdvanceProgressResult['rewardGranted']

// Event handlers only read and set documents. Sets are held back by openProgress.
type ProgressTx = Pick<Transaction, 'get' | 'set'>

export type ProgressContext = {
  tx: ProgressTx,
  db: Firestore,
  uid: string,
  requestId: string,
  nowMs: number,
  // Bonus points granted by this commit. The caller credits them once after all reads.
  awards: { points: number, reason: string }[],
  // True once a stop was newly recorded, so the caller can count the visit and the streak.
  stopRecorded: boolean,
  visitedCentreId?: string,
  completedTrail?: boolean,
  challenges?: Challenge[],
}

// Firestore transactions need every read before the first write. Several events in one commit
// would break that, so sets are queued and applied by flush after the last read.
function openProgress(tx: Transaction, db: Firestore, uid: string, requestId: string, nowMs: number) {
  const writes: (() => void)[] = []
  const deferred = {
    get: tx.get.bind(tx),
    set: (ref: DocumentReference, data: DocumentData, options?: SetOptions) => {
      writes.push(() => { if (options) tx.set(ref, data, options); else tx.set(ref, data) })
      return deferred
    },
  } as unknown as ProgressTx
  const ctx: ProgressContext = { tx: deferred, db, uid, requestId, nowMs, awards: [], stopRecorded: false }
  return { ctx, flush: () => writes.forEach((write) => write()) }
}

// Events that follow a newly recorded check-in. A trail check-in is a centre visit and a
// qualifying recurring activity for the dining streak.
const checkInFollowUps = (nowMs: number, challenges: Challenge[]): ProgressEvent[] => [
  ...challenges
    .filter((c) => c.criteria.activity === 'centre_visit')
    .map((c): ProgressEvent => ({ kind: 'challenge_activity', challengeId: c.id, activity: 'centre_visit' })),
  { kind: 'streak_activity', occurredAtMs: nowMs },
]

// A business rejection. Throwing it aborts the transaction, so nothing is written.
class Rejection extends Error {}

const NO_REWARD: Reward = { kind: 'none' }

const noChange = (progressId: string): AdvanceProgressResult => ({
  progressId,
  completed: false,
  rewardGranted: NO_REWARD,
})

// Builds an error result in the shape returned to the client.
const failure = (
  kind: 'unauthenticated' | 'missing_request_id' | 'validation',
  message: string,
): OperationResult<AdvanceProgressResult> => {
  return { ok: false, error: { kind, message } }
}

const isId = (value: unknown): value is string =>
  typeof value === 'string' && ID_PATTERN.test(value)

// Accepts only the user-driven events. Purchase and activity events are rejected here on purpose,
// so a client cannot forge a qualifying purchase or a streak activity.
function parseClientEvent(raw: unknown): ProgressEvent | null {
  if (!raw || typeof raw !== 'object') return null
  const e = raw as Record<string, unknown>
  const { kind, trailId, stopId, challengeId, to, withinRadius } = e

  if (kind === 'trail_start' && isId(trailId)) {
    return { kind, trailId }
  }
  if (kind === 'trail_transition' && isId(trailId) && (to === 'paused' || to === 'active' || to === 'abandoned')) {
    return { kind, trailId, to }
  }
  if (kind === 'stop_checkin' && isId(trailId) && isId(stopId) && typeof withinRadius === 'boolean') {
    return { kind, trailId, stopId, withinRadius }
  }
  if ((kind === 'challenge_join' || kind === 'challenge_leave') && isId(challengeId)) {
    return { kind, challengeId }
  }
  return null
}

function findTrail(trailId: string): Trail {
  const trail = TRAILS.find((t) => t.id === trailId)
  if (!trail) throw new Rejection('This trail does not exist.')
  return trail
}

// Reads and validates catalogue definitions within the same transaction as progress and rewards.
async function challengeDefinitions(ctx: ProgressContext): Promise<Challenge[]> {
  if (!ctx.challenges) {
    const snapshot = await ctx.tx.get(ctx.db.collection('challenges'))
    ctx.challenges = snapshot.docs.map(doc => parseChallenge(doc.id, doc.data()))
  }
  return ctx.challenges
}

async function findChallenge(ctx: ProgressContext, challengeId: string): Promise<Challenge> {
  const challenge = (await challengeDefinitions(ctx)).find(c => c.id === challengeId)
  if (!challenge) throw new Rejection('This challenge does not exist.')
  return challenge
}

const trailRef = (ctx: ProgressContext, trailId: string) =>
  ctx.db.doc(`users/${ctx.uid}/userTrails/${trailId}`)

const challengeRef = (ctx: ProgressContext, challengeId: string) =>
  ctx.db.doc(`users/${ctx.uid}/challengeProgress/${challengeId}`)

// Grants a trail or challenge reward. Callers must only call this once per completion,
// which the status checks in each branch guarantee. Points are queued on the context and
// credited by the caller in the same transaction.
async function grantReward(ctx: ProgressContext, reward: RewardSpec, reason: string): Promise<Reward> {
  if (reward.kind === 'points') {
    ctx.awards.push({ points: reward.points, reason })
    return { kind: 'points', points: reward.points }
  }
  await grantBadge(ctx, reward.badgeId)
  return { kind: 'badge', badgeId: reward.badgeId }
}

// Preserve the first earned timestamp. Deferred writes keep all reads before the transaction flush.
async function grantBadge(ctx: ProgressContext, badgeId: string): Promise<void> {
  const ref = ctx.db.doc(`users/${ctx.uid}/badges/${badgeId}`)
  if ((await ctx.tx.get(ref)).exists) return
  ctx.tx.set(ref, { badgeId, earnedAt: Timestamp.fromMillis(ctx.nowMs) })
}

// Counts only trusted committed purchases and distinct NEA centres, never raw location coordinates.
// The enclosing purchase or check in marker prevents request replays from advancing these counters.
async function recordBadgeActivity(ctx: ProgressContext, merchant?: Merchant): Promise<void> {
  const ref = ctx.db.doc(`users/${ctx.uid}/progress/badges`)
  const saved = (await ctx.tx.get(ref)).data() as { drinkPurchases?: number, centreIds?: string[] } | undefined
  const centreIds = new Set(saved?.centreIds ?? [])
  const centreId = ctx.visitedCentreId ?? merchant?.hawkerCentreId
  if (centreId?.startsWith('nea_')) centreIds.add(centreId)
  const drinkPurchases = (saved?.drinkPurchases ?? 0) + (merchant?.isDrinkStall ? 1 : 0)
  if (merchant) await grantBadge(ctx, 'b_first_bite')
  if (drinkPurchases >= 10) await grantBadge(ctx, 'b_kopi')
  if (centreIds.size >= 5) await grantBadge(ctx, 'b_explorer')
  if (ctx.completedTrail) await grantBadge(ctx, 'b_trailblazer')
  ctx.tx.set(ref, { drinkPurchases, centreIds: [...centreIds] })
}

// Starts a trail. Enforces the validity window, one open trail, and no restart of a completed trail.
async function startTrail(ctx: ProgressContext, trailId: string): Promise<AdvanceProgressResult> {
  const def = findTrail(trailId)
  if (ctx.nowMs < def.validityStartMs) throw new Rejection('This trail is not yet available.')
  if (ctx.nowMs > def.validityEndMs) throw new Rejection('This trail is no longer available.')

  const ref = trailRef(ctx, trailId)
  const existing = (await ctx.tx.get(ref)).data() as { status: TrailStatus, completedStopIds?: string[], rewardedStopIds?: string[] } | undefined
  if (existing && existing.status !== 'abandoned' && existing.status !== 'expired') {
    throw new Rejection(
      existing.status === 'completed'
        ? 'This trail is already completed.'
        : 'Only one active trail is allowed at a time.',
    )
  }

  // Reads done. Query open trails for the one-active rule.
  const open = await ctx.tx.get(
    ctx.db.collection(`users/${ctx.uid}/userTrails`).where('status', 'in', ['active', 'paused']),
  )
  const expired = open.docs.filter(record => {
    const definition = TRAILS.find(trail => trail.id === record.id)
    return definition && ctx.nowMs > definition.validityEndMs
  })
  if (open.size !== expired.length) throw new Rejection('Only one active trail is allowed at a time.')
  for (const record of expired) ctx.tx.set(record.ref, { status: 'expired' }, { merge: true })

  ctx.tx.set(ref, {
    trailId,
    status: 'active',
    completedStopIds: [],
    // Keep prior awards across abandonment and restart. Legacy completed stops do not receive retroactive points.
    rewardedStopIds: existing?.rewardedStopIds ?? existing?.completedStopIds ?? [],
    startedAt: Timestamp.fromMillis(ctx.nowMs),
    completedAt: null,
  })
  return noChange(trailId)
}

// Pauses, resumes, or abandons a trail. Each target allows only its valid source states.
async function transitionTrail(
  ctx: ProgressContext,
  trailId: string,
  to: TransitionTarget,
): Promise<AdvanceProgressResult> {
  findTrail(trailId)
  const ref = trailRef(ctx, trailId)
  const trail = (await ctx.tx.get(ref)).data() as { status: TrailStatus } | undefined
  if (!trail) throw new Rejection('This trail has not been started.')

  const allowedFrom: Record<TransitionTarget, TrailStatus[]> = {
    paused: ['active'],
    active: ['paused'],
    abandoned: ['active', 'paused'],
  }
  if (!allowedFrom[to].includes(trail.status)) {
    throw new Rejection(
      to === 'active' ? 'Only a paused trail can be resumed.' : 'This trail cannot change to that status.',
    )
  }
  // Completed stop IDs are kept, because only the status field changes.
  ctx.tx.set(ref, { status: to }, { merge: true })
  return noChange(trailId)
}

// Records a Check-In. The client reports the within-radius decision, which the server trusts for the prototype.
async function checkInStop(
  ctx: ProgressContext,
  event: { trailId: string, stopId: string, withinRadius: boolean },
): Promise<AdvanceProgressResult> {
  if (!event.withinRadius) {
    throw new Rejection('Check-in location is outside the permitted distance.')
  }
  const def = findTrail(event.trailId)
  if (!def.stops.some((stop) => stop.stopId === event.stopId)) {
    throw new Rejection('This trail stop does not exist.')
  }
  return completeStop(ctx, def, event.stopId)
}

// Records a qualifying purchase at a stop centre. The event stopId is informational.
// The centre match in resolvePurchaseStop decides which stop completes.
async function purchaseStop(
  ctx: ProgressContext,
  event: { trailId: string, centreId: string },
): Promise<AdvanceProgressResult> {
  const def = findTrail(event.trailId)
  const trail = (await ctx.tx.get(trailRef(ctx, event.trailId))).data() as
    | { status: TrailStatus, completedStopIds: string[] }
    | undefined
  if (!trail || trail.status !== 'active') return noChange(event.trailId)

  const match = resolvePurchaseStop(
    { trailId: def.id, stops: def.stops, completedStopIds: trail.completedStopIds },
    event.centreId,
  )
  if (!match) return noChange(event.trailId)
  return completeStop(ctx, def, match.stopId)
}

// Marks one stop complete and completes the trail when every stop is done.
// Reads come first, then reward grant, then writes, so the whole commit is all or nothing.
async function completeStop(ctx: ProgressContext, def: Trail, stopId: string): Promise<AdvanceProgressResult> {
  const ref = trailRef(ctx, def.id)
  const trail = (await ctx.tx.get(ref)).data() as
    | { status: TrailStatus, completedStopIds: string[], rewardedStopIds?: string[] }
    | undefined
  if (!trail) throw new Rejection('Start this trail before checking in.')
  if (trail.status !== 'active') throw new Rejection('This trail is not active.')

  // Past the validity end, record the expiry and complete nothing.
  if (ctx.nowMs > def.validityEndMs) {
    ctx.tx.set(ref, { status: 'expired' }, { merge: true })
    return noChange(def.id)
  }

  // A repeat check-in keeps the single existing completion and writes nothing.
  if (trail.completedStopIds.includes(stopId)) return noChange(def.id)

  ctx.stopRecorded = true
  ctx.visitedCentreId = def.stops.find(stop => stop.stopId === stopId)!.centreId
  const rewardedStopIds = trail.rewardedStopIds ?? trail.completedStopIds
  const stopPointsGranted = rewardedStopIds.includes(stopId) ? 0 : trailStopPoints(def, stopId)
  if (stopPointsGranted > 0) ctx.awards.push({ points: stopPointsGranted, reason: `Trail stop ${def.name}, ${stopId}` })
  const nextRewarded = [...new Set([...rewardedStopIds, stopId])]
  const nextDone = [...trail.completedStopIds, stopId]
  const reconcile = reconcileTrail(
    def.stops.map((stop) => stop.stopId),
    nextDone,
    ctx.nowMs,
    def.validityEndMs,
    ctx.nowMs,
  )

  if (!reconcile.complete) {
    ctx.tx.set(ref, { completedStopIds: nextDone, rewardedStopIds: nextRewarded }, { merge: true })
    return { progressId: def.id, completed: false, rewardGranted: NO_REWARD, stopPointsGranted }
  }

  // Status moves to completed in the same commit as the reward, so a second check-in cannot reward again.
  // Point totals are paid at stops. Only a configured badge is awarded at completion.
  ctx.completedTrail = true
  const rewardGranted = def.reward.kind === 'badge' ? await grantReward(ctx, def.reward, `Completed trail ${def.name}`) : NO_REWARD
  ctx.tx.set(
    ref,
    {
      status: 'completed',
      completedStopIds: nextDone,
      rewardedStopIds: nextRewarded,
      completedAt: Timestamp.fromMillis(ctx.nowMs),
    },
    { merge: true },
  )
  return { progressId: def.id, completed: true, rewardGranted, stopPointsGranted }
}

// Enrols the user in a challenge. A second join is rejected, so there is at most one progress record per challenge.
// Rejoining an abandoned challenge preserves its progress and distinct centre identifiers.
async function joinChallenge(ctx: ProgressContext, challengeId: string): Promise<AdvanceProgressResult> {
  const def = await findChallenge(ctx, challengeId)
  if (ctx.nowMs > def.expiryMs) throw new Rejection('This challenge is no longer available.')

  const ref = challengeRef(ctx, def.id)
  const existing = (await ctx.tx.get(ref)).data() as { status: ChallengeStatus, progress: number } | undefined
  if (existing && existing.status !== 'abandoned') throw new Rejection('You have already joined this challenge.')

  ctx.tx.set(ref, {
    challengeId: def.id,
    progress: existing?.progress ?? 0,
    status: 'joined' as ChallengeStatus,
    joinedAt: Timestamp.fromMillis(ctx.nowMs),
    abandonedAt: null,
  }, { merge: true })
  return noChange(def.id)
}

// Leaves an unfinished challenge without deleting progress or any earned rewards.
async function leaveChallenge(ctx: ProgressContext, challengeId: string): Promise<AdvanceProgressResult> {
  const def = await findChallenge(ctx, challengeId)
  if (ctx.nowMs > def.expiryMs) throw new Rejection('This challenge is no longer available.')
  const ref = challengeRef(ctx, def.id)
  const existing = (await ctx.tx.get(ref)).data() as { status: ChallengeStatus } | undefined
  if (!existing || !['joined', 'active'].includes(existing.status)) {
    throw new Rejection('Only an active challenge can be left.')
  }
  ctx.tx.set(ref, { status: 'abandoned', abandonedAt: Timestamp.fromMillis(ctx.nowMs) }, { merge: true })
  return noChange(def.id)
}

// Adds one unit of progress for a qualifying activity, then completes or expires the challenge.
async function challengeActivity(
  ctx: ProgressContext,
  event: { challengeId: string, activity: string },
): Promise<AdvanceProgressResult> {
  const def = await findChallenge(ctx, event.challengeId)
  if (event.activity !== def.criteria.activity) return noChange(def.id)

  const ref = challengeRef(ctx, def.id)
  const snap = await ctx.tx.get(ref)
  // Activity for a challenge the user has not joined is ignored, so it never blocks the purchase or check-in.
  if (!snap.exists && def.requiresJoining) return noChange(def.id)

  const current = (snap.data() ?? { progress: 0, status: 'active' }) as {
    progress: number,
    status: ChallengeStatus,
    centreIds?: string[],
  }
  // A finished challenge never advances again, so its reward is granted only once.
  // Abandoned challenges ignore activity until the user rejoins.
  if (current.status === 'completed' || current.status === 'expired' || current.status === 'abandoned') return noChange(def.id)

  const centreIds = new Set(current.centreIds ?? [])
  if (event.activity === 'centre_visit') {
    if (!ctx.visitedCentreId?.startsWith('nea_') || centreIds.has(ctx.visitedCentreId)) return noChange(def.id)
    centreIds.add(ctx.visitedCentreId)
  }
  const progress = event.activity === 'centre_visit' ? centreIds.size : current.progress + 1
  const evaluation = evaluateChallenge(progress, def.criteria.target, def.expiryMs, ctx.nowMs)

  let status: ChallengeStatus = evaluation.expired ? 'expired' : 'active'
  let rewardGranted: Reward = NO_REWARD
  if (evaluation.completed) {
    rewardGranted = await grantReward(ctx, def.reward, `Completed challenge ${def.objective}`)
    status = 'completed'
  }

  ctx.tx.set(ref, {
    challengeId: def.id, progress, status,
    ...(event.activity === 'centre_visit' ? {
      centreIds: [...centreIds],
      ...(current.centreIds === undefined && current.progress > 0 ? { legacyProgress: current.progress } : {}),
    } : {}),
  }, { merge: true })
  return { progressId: def.id, completed: evaluation.completed, rewardGranted }
}

// Advances the dining streak for a qualifying activity. Server hook only.
async function streakActivity(
  ctx: ProgressContext,
  event: { occurredAtMs: number },
): Promise<AdvanceProgressResult> {
  const ref = ctx.db.doc(`users/${ctx.uid}/streak/dining`)
  const snap = await ctx.tx.get(ref)
  const data = snap.data() as { count: number, lastActivityMs: number, lastDay?: string } | undefined
  // Legacy counts measured activities, not days. Preserve that total without treating it as verified daily progress.
  const verified = Boolean(data?.lastDay)
  const next = streakTransition(verified ? data!.lastActivityMs : null, event.occurredAtMs, verified ? data!.count : 0, STREAK_WINDOW_MS)
  const lastDay = new Date(event.occurredAtMs + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
  ctx.tx.set(ref, {
    count: next, lastActivityMs: event.occurredAtMs, lastDay,
    ...(data && !verified ? { legacyActivityCount: data.count } : {}),
  }, { merge: true })
  if (next >= 30) await grantBadge(ctx, 'b_regular')
  return { progressId: 'dining', completed: false, rewardGranted: NO_REWARD, streakCount: next }
}

// Applies one progress event inside an open transaction.
// It does not check or write a commit marker, so the caller owns idempotency.
// All reads happen before any write in each branch.
export async function applyProgressEvent(
  ctx: ProgressContext,
  event: ProgressEvent,
): Promise<AdvanceProgressResult> {
  switch (event.kind) {
    case 'trail_start':
      return startTrail(ctx, event.trailId)
    case 'trail_transition':
      return transitionTrail(ctx, event.trailId, event.to)
    case 'stop_checkin':
      return checkInStop(ctx, event)
    case 'stop_purchase':
      return purchaseStop(ctx, event)
    case 'challenge_join':
      return joinChallenge(ctx, event.challengeId)
    case 'challenge_leave':
      return leaveChallenge(ctx, event.challengeId)
    case 'challenge_activity':
      return challengeActivity(ctx, event)
    case 'streak_activity':
      return streakActivity(ctx, event)
  }
}

/**
 * Purchase progress hook for commitSimulatedPurchase (R6, R10, R12).
 * Inside the purchase transaction it completes a qualifying stop of the active trail, advances
 * purchase challenges, advances the daily dining streak and awards purchase and visit badges.
 * Trusted merchant catalogue metadata identifies drink stalls and NEA centres. Reads happen now. Writes wait for apply,
 * which the purchase calls after its own writes. Bonus points are returned so the purchase adds
 * them to the single points write it already makes, and their history entries are written here.
 * Any thrown error aborts the purchase too, keeping progress and purchase all or nothing.
 */
export const trailsPurchaseHook: PurchaseProgressHook = async (transaction, uid, payload, transactionId) => {
  const db = getFirestore()
  const nowMs = Date.now()
  const { ctx, flush } = openProgress(transaction, db, uid, transactionId, nowMs)
  const events: ProgressEvent[] = []

  const merchant = merchantSeed.find((m) => m.id === payload.merchantId)
  const open = await transaction.get(
    db.collection(`users/${uid}/userTrails`).where('status', '==', 'active').limit(1),
  )
  const activeTrailId = open.docs[0]?.id
  if (merchant && activeTrailId && TRAILS.some((t) => t.id === activeTrailId)) {
    events.push({ kind: 'stop_purchase', trailId: activeTrailId, centreId: merchant.centreId })
  }
  for (const c of (await challengeDefinitions(ctx)).filter((c) => c.criteria.activity === 'simulated_purchase')) {
    events.push({ kind: 'challenge_activity', challengeId: c.id, activity: 'simulated_purchase' })
  }
  events.push({ kind: 'streak_activity', occurredAtMs: nowMs })

  let progressId: string | undefined
  for (const event of events) {
    const result = await applyProgressEvent(ctx, event)
    if (event.kind === 'stop_purchase' && ctx.stopRecorded) progressId = result.progressId
  }

  await recordBadgeActivity(ctx, merchant)

  const owner = db.collection('users').doc(uid)
  return {
    progressId,
    bonusPoints: ctx.awards.reduce((sum, award) => sum + award.points, 0),
    apply: () => {
      flush()
      ctx.awards.forEach((award, index) => {
        transaction.set(owner.collection('pointEvents').doc(`progress_${transactionId}_${index}`), {
          points: award.points, reason: award.reason, at: Timestamp.fromMillis(nowMs), simulated: true,
        })
      })
    },
  }
}

// Callable entry point for the client. Validates the request, then commits one event atomically.
export const advanceChallengeTrailProgress = onCall(
  async (request): Promise<OperationResult<AdvanceProgressResult>> => {
    const uid = request.auth?.uid
    if (!uid) return failure('unauthenticated', 'Sign in to record progress.')

    const data = (request.data ?? {}) as { requestId?: unknown, payload?: { event?: unknown } }
    const requestId = typeof data.requestId === 'string' ? data.requestId : ''
    if (!requestId.trim()) return failure('missing_request_id', 'A request ID is required.')
    if (requestId.length > 128 || !REQUEST_ID_PATTERN.test(requestId)) {
      return failure('validation', 'The request ID is invalid.')
    }

    const event = parseClientEvent(data.payload?.event)
    if (!event) return failure('validation', 'This progress event is not allowed.')

    const db = getFirestore()
    const nowMs = Date.now()
    const markerRef = db.doc(`users/${uid}/commitMarkers/${requestId}`)

    try {
      const result = await db.runTransaction(async (tx) => {
        const { ctx, flush } = openProgress(tx, db, uid, requestId, nowMs)

        // A stored marker means this request already committed. Return its result and change nothing.
        const marker = await tx.get(markerRef)
        if (marker.exists) return marker.get('result') as AdvanceProgressResult

        const applied = await applyProgressEvent(ctx, event)
        if (ctx.stopRecorded) {
          await recordBadgeActivity(ctx)
          for (const followUp of checkInFollowUps(nowMs, await challengeDefinitions(ctx))) await applyProgressEvent(ctx, followUp)
        }
        // Points read last, then every queued write lands in this one transaction.
        if (ctx.awards.length) {
          await awardPointsInTransaction(tx, db, uid, { awards: ctx.awards, requestId })
        }
        flush()
        tx.set(markerRef, { result: applied, createdAt: Timestamp.fromMillis(nowMs) })
        return applied
      })
      return { ok: true, result }
    } catch (err) {
      if (err instanceof Rejection) return failure('validation', err.message)
      console.error('advanceChallengeTrailProgress failed', err)
      // Nothing was committed. The client keeps the activity unrecorded and can retry with the same request ID.
      throw new HttpsError('internal', 'Progress could not be recorded. Retry with the same request ID.')
    }
  },
)
