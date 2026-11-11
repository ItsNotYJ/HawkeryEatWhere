// functions/src/index.ts
// Placeholder Firebase Functions workspace: the five Trusted Cloud Functions as
// callable Functions. Foundation delivers declarations only. Each callable rejects
// with a typed not-implemented error; the real purchase, points, redeem, and
// progress business logic is owned by the later feature specs. (R8 AC1, R8 AC2, R9 AC3)
//
// Contract types import from src/contract as the single source of truth, so the
// Function signatures and the client wrappers (src/contract/callable.ts) cannot drift.

export { linkHouseholdWallet, unlinkHouseholdWallet, commitSimulatedPurchase } from './qrpayment'
export { createCdcQr, cancelCdcQr, inspectCdcQr, redeemCdcQr } from './cdcQr'
export { createVoucherQr, cancelVoucherQr, inspectVoucherQr, redeemVoucherQr } from './voucherQr'
export { getOneMapRoute } from './routing'

export { syncMembershipPerks, awardPoints, deductPoints, redeemReward, initializePoints, recordDiningActivity } from './rewards'
export { advanceChallengeTrailProgress } from './advanceChallengeTrailProgress'
