import { beforeEach, expect, test, vi } from 'vitest'
import type { User } from 'firebase/auth'

const mocks = vi.hoisted(() => ({ getPoints: vi.fn(), getRecords: vi.fn() }))
vi.mock('../src/lib/firebase', () => ({ firebaseApp: {} }))
vi.mock('firebase/functions', () => ({ getFunctions: vi.fn(), httpsCallable: () => async () => ({ data: { ok: true } }) }))
vi.mock('../src/lib/firestore', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: (...path: unknown[]) => path,
  runTransaction: async (_db: unknown, callback: (tx: unknown) => Promise<void>) => callback({ get: mocks.getPoints, set: vi.fn() }),
  collection: (...path: unknown[]) => path,
  query: (...parts: unknown[]) => parts,
  orderBy: vi.fn(),
  limit: vi.fn(),
  getDocFromServer: mocks.getPoints,
  getDocsFromServer: mocks.getRecords,
}))
import { loadRewardsSnapshot } from '../src/features/rewards/rewardsService'
const user = { uid: 'new-user' } as User

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getRecords.mockResolvedValue({ docs: [] })
  mocks.getPoints.mockResolvedValue({ exists: () => false, data: () => undefined })
})

test('a successfully read missing points document means zero points', async () => {
  mocks.getPoints.mockResolvedValue({ exists: () => false, data: () => undefined })
  expect(await loadRewardsSnapshot(user)).toEqual({ pointsBalance: 0, pointsEarnedYear: 0, badges: [], streak: { current: 0, best: 0 }, vouchers: [], history: [] })
})

test('existing points are preserved and invalid balances are not reported as zero', async () => {
  mocks.getPoints.mockResolvedValue({ exists: () => true, data: () => ({ pointsBalance: 120 }) })
  expect((await loadRewardsSnapshot(user)).pointsBalance).toBe(120)
  mocks.getPoints.mockResolvedValue({ exists: () => true, data: () => ({}) })
  await expect(loadRewardsSnapshot(user)).rejects.toThrow('Invalid Hawker Points balance.')
})

test('a failed server read remains an error', async () => {
  mocks.getPoints.mockRejectedValue(new Error('Offline'))
  await expect(loadRewardsSnapshot(user)).rejects.toThrow('Offline')
})
