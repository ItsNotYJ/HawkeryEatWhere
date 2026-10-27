// src/contract/index.ts
// Cross-Feature Contract: the five trusted operations as typed request/response pairs.
// All amounts are integer cents. All values are simulated. No real money moves.
// Types only, no business logic. (R8 AC1, R8 AC2, R8 AC6)

export type Cents = number // non-negative integer

export type RequestId = string // caller-supplied, unique per intended commit

// Every operation shares this envelope. requestId makes commits idempotent. (R8 AC6)
export type CommitInput<T> = { requestId: RequestId; payload: T }

export type OperationError =
  | { kind: 'unauthenticated' } // no valid session (R8 AC8)
  | { kind: 'missing_request_id' } // commit without a Request ID (R8 AC6)
  | { kind: 'validation' } // payload failed validation
  | { kind: 'conflict' } // for example insufficient balance or points
  | { kind: 'internal' } // a record update could not be applied (R8 AC4)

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

export type AdvanceProgressPayload = { challengeOrTrailId: string; step: string }
export type AdvanceProgressResult = { progressId: string; completed: boolean }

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
