// src/contract/index.ts
// Cross-Feature Contract: the five trusted operations as typed request/response pairs.
// All amounts are integer cents. All values are simulated. No real money moves.
// Types only, no business logic. (R8 AC1, R8 AC2, R8 AC6)

export type Cents = number // non-negative integer

export type RequestId = string // caller-supplied, unique per intended commit

// Every operation shares this envelope. requestId makes commits idempotent. (R8 AC6)
export type CommitInput<T> = { requestId: RequestId; payload: T }

export type OperationError =
  | { kind: 'unauthenticated'; message?: string } // no valid session (R8 AC8)
  | { kind: 'missing_request_id'; message?: string } // commit without a Request ID (R8 AC6)
  | { kind: 'validation'; message?: string } // payload failed validation
  | { kind: 'conflict'; message?: string } // for example insufficient balance or points
  | { kind: 'internal'; message?: string } // a record update could not be applied (R8 AC4)

// Result is either a committed value or a typed error. On error no record changed.
export type OperationResult<R> =
  | { ok: true; result: R }
  | { ok: false; error: OperationError }

// --- Operation payloads and results ---

export type PurchasePayload = {
  merchantId: string
  amountCents: Cents
  allocation: {
    generalCents: Cents
    supermarketCents: Cents
    voucherCents: Cents
    otherCents: Cents
    cashCents: Cents
  } // sums to amountCents
  voucherId?: string
  // Expected immediate discount, the server verifies it and allocations sum to the net amount.
  cashbackCents?: Cents
  transactionLimitCents?: Cents
}
export type PurchaseResult = {
  transactionId: string
  pointsEarned: number
  walletBalanceCents: Cents
}

export type AwardPointsPayload = { points: number; reason: string }
export type DeductPointsPayload = { points: number; reason: string }
export type PointsResult = { pointsBalance: number }

export type RedeemRewardPayload = { rewardId: string; costPoints: number }
export type RedeemRewardResult = { voucherId: string; pointsBalance: number }

export type ProgressEvent =
  | { kind: 'trail_start', trailId: string }
  | { kind: 'trail_transition', trailId: string, to: 'paused' | 'active' | 'abandoned' }
  | { kind: 'stop_checkin', trailId: string, stopId: string, withinRadius: boolean }
  | { kind: 'stop_purchase', trailId: string, centreId: string }
  | { kind: 'challenge_join', challengeId: string }
  | { kind: 'challenge_leave', challengeId: string }
  | { kind: 'challenge_activity', challengeId: string, activity: string }
  | { kind: 'streak_activity', occurredAtMs: number }

export type ProgressReward =
  | { kind: 'none' }
  | { kind: 'points', points: number }
  | { kind: 'badge', badgeId: string }

// The event is the only payload field. requestId comes from CommitInput.
export type AdvanceProgressPayload = { event: ProgressEvent }
export type AdvanceProgressResult = {
  progressId: string,
  completed: boolean,
  rewardGranted: ProgressReward,
  streakCount?: number,
  stopPointsGranted?: number,
}

// --- The five trusted operations ---

export interface CrossFeatureOperations {
  commitSimulatedPurchase(
    input: CommitInput<PurchasePayload>,
  ): Promise<OperationResult<PurchaseResult>>

  awardPoints(
    input: CommitInput<AwardPointsPayload>,
  ): Promise<OperationResult<PointsResult>>

  deductPoints(
    input: CommitInput<DeductPointsPayload>,
  ): Promise<OperationResult<PointsResult>>

  redeemReward(
    input: CommitInput<RedeemRewardPayload>,
  ): Promise<OperationResult<RedeemRewardResult>>

  advanceChallengeTrailProgress(
    input: CommitInput<AdvanceProgressPayload>,
  ): Promise<OperationResult<AdvanceProgressResult>>
}
