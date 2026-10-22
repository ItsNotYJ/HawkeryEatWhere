import { afterEach, expect, test, vi } from 'vitest'
import { getOperations } from '../src/contract/provider'
import { callableOperations } from '../src/contract/callable'
import { stubOperations } from '../src/contract/stubs/stubs'

// The five operation names the contract interface requires. The provider, both
// implementations, and the placeholder Functions must expose exactly these.
const OPERATIONS = [
  'commitSimulatedPurchase',
  'awardPoints',
  'deductPoints',
  'redeemReward',
  'advanceChallengeTrailProgress',
] as const

afterEach(() => {
  vi.unstubAllEnvs()
})

test('rewards uses its callable while unfinished operations remain stubbed', () => {
  vi.stubEnv('VITE_USE_REAL_FUNCTIONS', '')
  expect(getOperations().redeemReward).toBe(callableOperations.redeemReward)
  expect(getOperations().commitSimulatedPurchase).toBe(stubOperations.commitSimulatedPurchase)
})

test('getOperations returns the callable wrappers when VITE_USE_REAL_FUNCTIONS is set', () => {
  vi.stubEnv('VITE_USE_REAL_FUNCTIONS', '1')
  expect(getOperations()).toBe(callableOperations)
})

test('both implementations expose exactly the five contract operations', () => {
  for (const name of OPERATIONS) {
    expect(typeof (stubOperations as Record<string, unknown>)[name]).toBe('function')
    expect(typeof (callableOperations as Record<string, unknown>)[name]).toBe('function')
  }
  expect(Object.keys(callableOperations).sort()).toEqual([...OPERATIONS].sort())
})
