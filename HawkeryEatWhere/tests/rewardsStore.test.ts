import { afterEach, expect, test, vi } from 'vitest'
import { createStubOperations } from '../src/contract/stubs/stubs'
import { CATALOGUE, SEED_POINTS } from '../src/features/rewards/rewardsData'

// Loads a fresh rewards store whose contract is a stub bound to the given session.
// The store is module scoped, so each test resets modules to start from a clean state.
async function loadStore(signedIn: boolean) {
  vi.resetModules()
  const ops = createStubOperations({ auth: { currentUser: signedIn ? { uid: 'u1' } : null } })
  vi.doMock('../src/contract/provider', () => ({ getOperations: () => ops }))
  const store = await import('../src/features/rewards/rewardsStore')
  await store.initRewards()
  return store
}

afterEach(() => {
  vi.doUnmock('../src/contract/provider')
})

test('a signed in user sees the committed balance and can redeem an affordable reward', async () => {
  const store = await loadStore(true)
  expect(store.getModel().mode).toBe('live')
  expect(store.getModel().pointsBalance).toBe(SEED_POINTS)

  const reward = CATALOGUE.find((r) => r.costPoints <= SEED_POINTS)!
  const vouchersBefore = store.getModel().vouchers.length
  const outcome = await store.redeemReward(reward)

  expect(outcome.ok).toBe(true)
  expect(store.getModel().pointsBalance).toBe(SEED_POINTS - reward.costPoints)
  expect(store.getModel().vouchers).toHaveLength(vouchersBefore + 1)
  expect(store.getModel().history[0].delta).toBe(-reward.costPoints)
})

test('redeeming a reward that costs more than the balance changes nothing', async () => {
  const store = await loadStore(true)
  const reward = CATALOGUE.find((r) => r.costPoints > SEED_POINTS)!
  const before = store.getModel()

  const outcome = await store.redeemReward(reward)

  expect(outcome).toEqual({ ok: false, reason: 'conflict' })
  expect(store.getModel()).toBe(before)
})

test('without a session the catalogue is a preview and redemption is refused', async () => {
  const store = await loadStore(false)
  expect(store.getModel().mode).toBe('guest')

  const outcome = await store.redeemReward(CATALOGUE[0])

  expect(outcome).toEqual({ ok: false, reason: 'guest' })
})
