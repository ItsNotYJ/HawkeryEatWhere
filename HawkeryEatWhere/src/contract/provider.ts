// src/contract/provider.ts
// The stub-or-callable seam. Every feature imports the CrossFeatureOperations interface
// and calls getOperations(), never a concrete implementation. Flipping
// VITE_USE_REAL_FUNCTIONS swaps the in-repo stubs for the real callable Functions with
// no caller change. (R9 AC1, R9 AC3)

import type { CrossFeatureOperations } from './featureInterfaces'
import { stubOperations } from './stubs/stubs'
import { callableOperations } from './callable'

export function getOperations(): CrossFeatureOperations {
  return ['true', '1'].includes(import.meta.env.VITE_USE_REAL_FUNCTIONS) ? callableOperations : stubOperations
}
