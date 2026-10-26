import { beforeEach, expect, test, vi } from 'vitest'
import type { User } from 'firebase/auth'
import type { RewardsSnapshot } from '../src/features/rewards/rewardsService'

const mocks = vi.hoisted(() => ({
  auth: { currentUser: { uid: 'u1', getIdToken: async () => 'token' } as User | null },
  read: vi.fn(),
  redeem: vi.fn(),
  onChange: undefined as (() => void) | undefined,
  unsubscribe: vi.fn(),
}))
vi.mock('../src/lib/firebase', () => ({ auth: mocks.auth }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, callback: () => void) => {
    mocks.onChange = callback
    return mocks.unsubscribe
  },
}))
vi.mock('../src/features/rewards/rewardsService', () => ({ loadRewardsSnapshot: mocks.read }))
vi.mock('../src/contract/provider', () => ({ getOperations: () => ({ redeemReward: mocks.redeem }) }))

const empty: RewardsSnapshot = { pointsBalance: 0, pointsEarnedYear: 0, badges: [], streak: { current: 0, best: 0 }, vouchers: [], history: [] }

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  mocks.auth.currentUser = { uid: 'u1', getIdToken: async () => 'token' } as User
  mocks.read.mockResolvedValue(empty)
})

test('a new account loads zero points with no demo vouchers or history', async () => {
  const store = await import('../src/features/rewards/rewardsStore')
  await store.initRewards()
  expect(mocks.read).toHaveBeenCalledWith(mocks.auth.currentUser)
  expect(store.getModel()).toMatchObject({ ...empty, mode: 'live' })
  expect(mocks.redeem).not.toHaveBeenCalled()
})

test('later sign ins preserve the saved balance and read failures offer retry', async () => {
  const store = await import('../src/features/rewards/rewardsStore')
  mocks.read.mockResolvedValueOnce({ ...empty, pointsBalance: 75 })
  await store.initRewards()
  expect(store.getModel().pointsBalance).toBe(75)
  mocks.read.mockRejectedValueOnce(new Error('Unavailable'))
  await store.retryRewards()
  expect(store.getModel()).toMatchObject({ ...empty, mode: 'guest', canRetry: true })
  await store.retryRewards()
  expect(store.getModel()).toMatchObject({ ...empty, mode: 'live', canRetry: false })
})

test('account changes and cleanup discard earlier account data and pending reads', async () => {
  const store = await import('../src/features/rewards/rewardsStore')
  const cleanup = store.observeRewards()
  let finish!: (value: RewardsSnapshot) => void
  mocks.read.mockReturnValueOnce(new Promise<RewardsSnapshot>((resolve) => { finish = resolve }))
  const pending = store.initRewards()
  mocks.auth.currentUser = { uid: 'u2', getIdToken: async () => 'token' } as User
  mocks.onChange!()
  await vi.waitFor(() => expect(store.getModel().mode).toBe('live'))
  finish({ ...empty, pointsBalance: 999 })
  await pending
  expect(store.getModel().pointsBalance).toBe(0)
  cleanup()
  expect(mocks.unsubscribe).toHaveBeenCalled()
  expect(store.getModel()).toMatchObject({ ...empty, mode: 'loading' })
})

test('signing out clears rewards and does not read Firestore', async () => {
  const store = await import('../src/features/rewards/rewardsStore')
  mocks.auth.currentUser = null
  await store.initRewards()
  expect(store.getModel()).toMatchObject({ ...empty, mode: 'guest' })
  expect(mocks.read).not.toHaveBeenCalled()
})

test('a rejected server catalogue entry preserves points, vouchers and history', async () => {
  const store = await import('../src/features/rewards/rewardsStore')
  const { CATALOGUE } = await import('../src/features/rewards/rewardsData')
  mocks.read.mockResolvedValue({ ...empty, pointsBalance: 3096 })
  mocks.redeem.mockResolvedValue({ ok: false, error: { kind: 'validation' } })
  await store.initRewards()
  const before = store.getModel()
  expect(await store.redeemReward(CATALOGUE.find(reward => reward.id === 'r_fairprice_5')!)).toEqual({ ok: false, reason: 'validation' })
  expect(store.getModel()).toBe(before)
})

test('a successful redemption changes spendable points without lowering annual membership points', async () => {
  const store = await import('../src/features/rewards/rewardsStore')
  const { CATALOGUE } = await import('../src/features/rewards/rewardsData')
  mocks.read.mockResolvedValue({ ...empty, pointsBalance: 500, pointsEarnedYear: 1600 })
  mocks.redeem.mockResolvedValue({ ok: true, result: { voucherId: 'new-owned', pointsBalance: 300 } })
  await store.initRewards()
  expect((await store.redeemReward(CATALOGUE.find(reward => reward.id === 'r_hew_2')!)).ok).toBe(true)
  expect(store.getModel()).toMatchObject({ pointsBalance: 300, pointsEarnedYear: 1600 })
})
