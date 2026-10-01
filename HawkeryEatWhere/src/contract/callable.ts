// src/contract/callable.ts
// Thin httpsCallable wrappers mapping each operation to its placeholder Cloud Function.
// No business logic lives here. The real behavior arrives with the feature specs that
// own each Function; Foundation ships only these wrappers and the placeholders they
// target. The provider (src/contract/provider.ts) selects these when
// VITE_USE_REAL_FUNCTIONS is set, otherwise the in-repo stubs. (R8 AC2, R9 AC3)

import { getFunctions, httpsCallable } from 'firebase/functions'
import { firebaseApp } from '../lib/firebase'
import type {
  AdvanceProgressPayload,
  AdvanceProgressResult,
  AwardPointsPayload,
  CommitInput,
  CrossFeatureOperations,
  DeductPointsPayload,
  OperationResult,
  PointsResult,
  PurchasePayload,
  PurchaseResult,
  RedeemRewardPayload,
  RedeemRewardResult,
} from './featureInterfaces'

// Functions instance is lazy and shared. Null until Firebase is configured, which keeps
// the starter importable before a project exists (mirrors src/lib/firebase.ts).
const functions = firebaseApp ? getFunctions(firebaseApp) : null

// ponytail: one generic caller is the whole wrapper. Each operation differs only by its
// Function name and payload/result types, so a single helper beats five near-identical
// bodies. Ceiling: it trusts the callable to already return an OperationResult shape; it
// does not re-validate the result. A thrown callable error (e.g. the placeholder's
// 'unimplemented') maps to a typed { kind: 'internal' } so callers see OperationResult,
// never a raw throw. Upgrade path: the feature specs implement the real Functions.
function call<T, R>(name: string): (input: CommitInput<T>) => Promise<OperationResult<R>> {
  return async (input) => {
    if (!functions) return { ok: false, error: { kind: 'internal' } }
    try {
      const fn = httpsCallable<CommitInput<T>, OperationResult<R>>(functions, name)
      const { data } = await fn(input)
      return data
    } catch {
      return { ok: false, error: { kind: 'internal' } }
    }
  }
}

export const callableOperations: CrossFeatureOperations = {
  commitSimulatedPurchase: call<PurchasePayload, PurchaseResult>('commitSimulatedPurchase'),
  awardPoints: call<AwardPointsPayload, PointsResult>('awardPoints'),
  deductPoints: call<DeductPointsPayload, PointsResult>('deductPoints'),
  redeemReward: call<RedeemRewardPayload, RedeemRewardResult>('redeemReward'),
  advanceChallengeTrailProgress: call<AdvanceProgressPayload, AdvanceProgressResult>(
    'advanceChallengeTrailProgress',
  ),
}
