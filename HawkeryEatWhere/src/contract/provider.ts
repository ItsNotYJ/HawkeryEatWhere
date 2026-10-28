// src/contract/provider.ts
// Rewards and Trails always use their trusted callables, because their screens read the
// Firestore records those Functions write. The flag selects the implementation for
// unfinished operations while their feature work is in progress.

import type { CrossFeatureOperations } from './featureInterfaces'
import { stubOperations } from './stubs/stubs'
import { callableOperations } from './callable'

const developmentOperations: CrossFeatureOperations = {
  ...stubOperations,
  redeemReward: callableOperations.redeemReward,
  advanceChallengeTrailProgress: callableOperations.advanceChallengeTrailProgress,
}

export function getOperations(): CrossFeatureOperations {
  return ['true', '1'].includes(import.meta.env.VITE_USE_REAL_FUNCTIONS) ? callableOperations : developmentOperations
}
