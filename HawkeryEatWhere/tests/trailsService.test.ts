import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const reads = vi.hoisted(() => vi.fn())
vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, ...path: string[]) => path.join('/'),
  getDocsFromServer: reads,
}))
vi.mock('../src/contract/provider', () => ({ getOperations: vi.fn() }))
vi.mock('../src/lib/firestore', () => ({ db: {} }))
vi.mock('../src/lib/firebase', () => ({ auth: { currentUser: { uid: 'owner' } } }))
const { loadTrailsProgress, LOAD_TIMEOUT_MS, withTimeout } = await import('../src/features/trails/trailsService')
const snapshot = (id: string, data: object) => ({ docs: [{ id, data: () => data }] })
beforeEach(() => reads.mockReset().mockResolvedValue({ docs: [] }))
afterEach(() => vi.useRealTimers())

test('reads only the signed in owner and distinguishes empty collections from failures', async () => {
  await expect(loadTrailsProgress()).resolves.toEqual({ trails: [], challenges: [], badgeIds: [], unavailable: {} })
  expect(reads.mock.calls.map(([path]) => path)).toEqual([
    'users/owner/userTrails', 'users/owner/challengeProgress', 'users/owner/badges',
  ])
})

test('a denied collection does not discard successful challenge and badge reads', async () => {
  reads.mockRejectedValueOnce({ code: 'permission-denied' })
    .mockResolvedValueOnce(snapshot('challenge-five-visits', { progress: 2, status: 'active' }))
    .mockResolvedValueOnce(snapshot('badge-five-visits', {}))
  const result = await loadTrailsProgress()
  expect(result.unavailable?.trails).toContain('denied')
  expect(result.challenges).toEqual([{ challengeId: 'challenge-five-visits', progress: 2, status: 'active' }])
  expect(result.badgeIds).toEqual(['badge-five-visits'])
  expect(result.unavailable?.challenges).toBeUndefined()
})

test('invalid records invalidate only their own section', async () => {
  reads.mockResolvedValueOnce(snapshot('trail-classics', { status: 'active', completedStopIds: [42] }))
    .mockResolvedValueOnce(snapshot('challenge-five-visits', { progress: -1, status: 'active' }))
    .mockResolvedValueOnce(snapshot('badge-five-visits', {}))
  const result = await loadTrailsProgress()
  expect(result.unavailable?.trails).toBeTruthy()
  expect(result.unavailable?.challenges).toBeTruthy()
  expect(result.badgeIds).toEqual(['badge-five-visits'])
})

test('a stalled collection times out while other sections remain available', async () => {
  vi.useFakeTimers()
  reads.mockImplementationOnce(() => new Promise(() => {}))
  const result = loadTrailsProgress()
  await vi.advanceTimersByTimeAsync(LOAD_TIMEOUT_MS)
  expect((await result).unavailable?.trails).toContain('could not be reached')
  expect((await result).unavailable?.badges).toBeUndefined()
})

test('settled operations clear their timeout, and timed out operations reject', async () => {
  vi.useFakeTimers()
  await expect(withTimeout(Promise.resolve(42), 100, 'timeout')).resolves.toBe(42)
  expect(vi.getTimerCount()).toBe(0)
  const pending = expect(withTimeout(new Promise(() => {}), 100, 'timeout')).rejects.toThrow('timeout')
  await vi.advanceTimersByTimeAsync(100)
  await pending
  expect(vi.getTimerCount()).toBe(0)
})
