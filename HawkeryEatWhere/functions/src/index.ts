// functions/src/index.ts
// Placeholder Firebase Functions workspace: the five Trusted Cloud Functions as
// callable Functions. Foundation delivers declarations only. Each callable rejects
// with a typed not-implemented error; the real purchase, points, redeem, and
// progress business logic is owned by the later feature specs. (R8 AC1, R8 AC2, R9 AC3)
//
// Contract types import from src/contract as the single source of truth, so the
// Function signatures and the client wrappers (src/contract/callable.ts) cannot drift.

import { onCall, HttpsError, type CallableRequest } from 'firebase-functions/v2/https'
import type {
  AdvanceProgressPayload,
  AdvanceProgressResult,
  CommitInput,
  OperationResult,
} from '../../src/contract/featureInterfaces'

export { linkHouseholdWallet, unlinkHouseholdWallet, commitSimulatedPurchase } from './qrpayment'
export { createCdcQr, cancelCdcQr, inspectCdcQr, redeemCdcQr } from './cdcQr'
export { createVoucherQr, cancelVoucherQr, inspectVoucherQr, redeemVoucherQr } from './voucherQr'
export { getOneMapRoute } from './routing'

// Hawker Points and reward redemption are implemented by the Rewards feature.
export { awardPoints, deductPoints, redeemReward, initializePoints, recordDiningActivity } from './rewards'

// ponytail: single not-implemented thrower, one guard shared by all five callables
// instead of five copies. The 'unimplemented' HttpsError is the typed not-implemented
// signal; the client wrapper maps it to OperationResult. Upgrade path: each feature spec
// replaces the matching handler body with its real transactional logic.
function notImplemented(name: string): never {
  throw new HttpsError('unimplemented', `${name} is a Foundation placeholder; implemented by its feature spec.`)
}

// Each handler takes the shared CommitInput envelope and would return an OperationResult.
// The return type is declared for the contract shape even though the body never returns.
export const advanceChallengeTrailProgress = onCall(
  (_req: CallableRequest<CommitInput<AdvanceProgressPayload>>): OperationResult<AdvanceProgressResult> =>
    notImplemented('advanceChallengeTrailProgress'),
)
