import { beforeEach, expect, test, vi } from 'vitest'
import type { User } from 'firebase/auth'

const mocks = vi.hoisted(() => ({ getPoints: vi.fn(), getRecords: vi.fn(), callable: vi.fn() }))
vi.mock('../src/lib/firebase', () => ({ firebaseApp: {} }))
vi.mock('firebase/functions', () => ({ getFunctions: vi.fn(), httpsCallable: mocks.callable }))
vi.mock('../src/lib/firestore', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: (...path: unknown[]) => path,
  runTransaction: async (_db: unknown, callback: (tx: unknown) => Promise<void>) => callback({ get: mocks.getPoints, set: vi.fn() }),
  collection: (...path: unknown[]) => path,
  query: (...parts: unknown[]) => parts,
  orderBy: vi.fn(),
  limit: vi.fn(),
  where: vi.fn((...args) => args),
  Timestamp: { fromMillis: (value: number) => ({ toMillis: () => value }) },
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

test('legacy purchase identifiers become readable receipt links without fabricating a merchant', async () => {
  const timestamp = { toMillis: () => 1000 }
  mocks.getRecords.mockResolvedValueOnce({ docs: [] }).mockResolvedValueOnce({ docs: [{ id: 'purchase123', data: () => ({ points: 15, reason: 'purchase123', at: timestamp }) }] }).mockResolvedValueOnce({ docs: [] })
  const snapshot = await loadRewardsSnapshot(user)
  expect(snapshot.history[0]).toMatchObject({ reason: 'Purchase points', source: { kind: 'purchase', id: 'purchase123' }, delta: 15 })
})

test('voucher history resolves the issued snapshot and retains its original cost', async () => {
  const timestamp = { toMillis: () => 1000 }
  mocks.getRecords.mockResolvedValueOnce({ docs: [{ id: 'voucher123', data: () => ({ rewardId: 'r_fairprice_10', title: '$10 FairPrice Voucher', costPoints: 2400, valueCents: 1000, issuedAt: timestamp, expiry: { toMillis: () => Date.now() + 86400000 } }) }] })
    .mockResolvedValueOnce({ docs: [{ id: 'voucher123', data: () => ({ points: -2400, reason: 'Old label', at: timestamp, balanceAfter: 100 }) }] }).mockResolvedValueOnce({ docs: [] })
  const snapshot = await loadRewardsSnapshot(user)
  expect(snapshot.history[0]).toMatchObject({ reason: 'Redeemed $10 FairPrice Voucher', source: { kind: 'voucher', id: 'voucher123' }, balanceAfter: 100 })
  expect(snapshot.vouchers[0].costPoints).toBe(2400)
})

test('legacy purchase labels use the linked merchant name when its transaction is available', async () => {
  const timestamp = { toMillis: () => 1000 }
  mocks.getRecords.mockResolvedValueOnce({ docs: [] })
    .mockResolvedValueOnce({ docs: [{ id: 'purchase123', data: () => ({ points: 15, reason: 'purchase123', at: timestamp }) }] })
    .mockResolvedValueOnce({ docs: [] })
    .mockResolvedValueOnce({ docs: [] })
    .mockResolvedValueOnce({ docs: [{ id: 'purchase123', data: () => ({ merchantName: 'Uncle Lim Chicken Rice' }) }] })
  expect((await loadRewardsSnapshot(user)).history[0].reason).toBe('Purchase at Uncle Lim Chicken Rice')
})

test('membership sums every yearly credit, keeps redeemed points and adds new purchase credits', async () => {
  const at = Date.UTC(2026, 5, 1)
  let ledger = Array.from({ length: 60 }, (_, i) => ({ id: String(i), data: () => ({ points: 10, at: { toMillis: () => at } }) }))
  ledger.push({ id: 'spent', data: () => ({ points: -500, at: { toMillis: () => at } }) })
  mocks.getPoints.mockResolvedValue({ exists: () => true, data: () => ({ pointsBalance: 100, year: 2026, pointsEarnedYear: 100 }) })
  mocks.getRecords.mockImplementation(async (parts: unknown[]) => ({ docs: parts.some(part => Array.isArray(part) && part[0] === 'at') ? ledger : [] }))
  expect((await loadRewardsSnapshot(user, at)).pointsEarnedYear).toBe(600)
  ledger = [...ledger, { id: 'new-purchase', data: () => ({ points: 15, at: { toMillis: () => at } }) }]
  expect((await loadRewardsSnapshot(user, at)).pointsEarnedYear).toBe(615)
  ledger.push({ id: 'spent-again', data: () => ({ points: -100, at: { toMillis: () => at } }) })
  expect((await loadRewardsSnapshot(user, at)).pointsEarnedYear).toBe(615)
})

test('membership query uses Singapore calendar boundaries and never treats a legacy balance as earnings', async () => {
  const { where } = await import('firebase/firestore')
  mocks.getPoints.mockResolvedValue({ exists: () => true, data: () => ({ pointsBalance: 5000 }) })
  const now = Date.UTC(2026, 11, 31, 16)
  expect((await loadRewardsSnapshot(user, now)).pointsEarnedYear).toBe(0)
  const boundaries = vi.mocked(where).mock.calls.filter(call => call[0] === 'at')
  expect((boundaries[0][2] as { toMillis: () => number }).toMillis()).toBe(Date.UTC(2026, 11, 31, 16))
  expect((boundaries[1][2] as { toMillis: () => number }).toMillis()).toBe(Date.UTC(2027, 11, 31, 16))
})

test('invalid annual credit data reports unavailable membership instead of a guessed total', async () => {
  mocks.getRecords.mockResolvedValueOnce({ docs: [] }).mockResolvedValueOnce({ docs: [] }).mockResolvedValueOnce({ docs: [] }).mockResolvedValueOnce({ docs: [{ data: () => ({ points: NaN }) }] })
  await expect(loadRewardsSnapshot(user)).rejects.toThrow('Invalid yearly points.')
})

test('saved points load in Functions mode without waiting for membership reconciliation', async () => {
  vi.stubEnv('VITE_USE_REAL_FUNCTIONS', 'true')
  try {
    mocks.callable.mockImplementation(() => { throw new Error('Membership must not block points reads') })
    mocks.getPoints.mockResolvedValue({ exists: () => true, data: () => ({ pointsBalance: 120 }) })
    expect((await loadRewardsSnapshot(user)).pointsBalance).toBe(120)
    expect(mocks.callable).not.toHaveBeenCalled()
  } finally { vi.unstubAllEnvs() }
})
