// src/contract/provider.ts
// Rewards always uses its trusted callable. The flag selects the implementation
// for unfinished operations while their feature work is in progress.

import type { CrossFeatureOperations } from './featureInterfaces'
import { stubOperations } from './stubs/stubs'
import { callableOperations } from './callable'

const developmentOperations: CrossFeatureOperations = {
  ...stubOperations,
  redeemReward: callableOperations.redeemReward,
}

export function getOperations(): CrossFeatureOperations {
  return ['true', '1'].includes(import.meta.env.VITE_USE_REAL_FUNCTIONS) ? callableOperations : developmentOperations
}
