import { beforeEach, expect, test, vi } from 'vitest'

// The seam reads one owner document. Firestore is replaced so the read outcome is controlled.
const getDoc = vi.fn()
vi.mock('firebase/firestore', () => ({ doc: (...path: unknown[]) => path, getDocFromServer: (ref: unknown) => getDoc(ref) }))
vi.mock('../src/lib/firestore', () => ({ db: {} }))
vi.mock('../src/lib/firebase', () => ({ auth: { currentUser: { uid: 'owner' } } }))

const { realTrailsStreakSeam } = await import('../src/features/trails/seams/trailsStreak')

beforeEach(() => getDoc.mockReset())

test('a successful read with no streak record returns zero', async () => {
  getDoc.mockResolvedValue({ exists: () => false })
  await expect(realTrailsStreakSeam.getStreak()).resolves.toEqual({ count: 0 })
})

test('a recent streak returns its stored count and a lapsed one returns zero', async () => {
  getDoc.mockResolvedValue({ exists: () => true, data: () => ({ count: 4, lastActivityMs: Date.now() - 1000 }) })
  await expect(realTrailsStreakSeam.getStreak()).resolves.toEqual({ count: 4 })
  getDoc.mockResolvedValue({ exists: () => true, data: () => ({ count: 4, lastActivityMs: Date.now() - 2 * 86_400_000 }) })
  await expect(realTrailsStreakSeam.getStreak()).resolves.toEqual({ count: 0 })
})

test('a failed or invalid read rejects instead of returning zero', async () => {
  getDoc.mockRejectedValue(new Error('offline'))
  await expect(realTrailsStreakSeam.getStreak()).rejects.toThrow()
  getDoc.mockResolvedValue({ exists: () => true, data: () => ({ count: -1 }) })
  await expect(realTrailsStreakSeam.getStreak()).rejects.toThrow()
})
