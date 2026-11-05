import { beforeEach, expect, test, vi } from 'vitest'

const { listen, stop } = vi.hoisted(() => ({ listen: vi.fn(), stop: vi.fn() }))
vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, ...path: string[]) => path.join('/'),
  onSnapshot: listen,
}))
vi.mock('../src/lib/firestore', () => ({ db: {} }))
const { subscribeToBadgeAwards, subscribeToTrailStops } = await import('../src/features/trails/badgeSubscription')

beforeEach(() => { listen.mockReset().mockReturnValue(stop); stop.mockClear() })
const snapshot = (ids: string[], fromCache = false, hasPendingWrites = false) => ({
  docs: ids.map(id => ({ id })), metadata: { fromCache, hasPendingWrites },
})

test('only committed new badges celebrate, with no history replay or duplicate awards', () => {
  const earned = vi.fn()
  const error = vi.fn()
  const unsubscribe = subscribeToBadgeAwards('owner', earned, error)
  expect(listen.mock.calls[0][0]).toBe('users/owner/badges')
  const next = listen.mock.calls[0][2]
  next(snapshot([], true))
  next(snapshot(['old']))
  expect(earned).not.toHaveBeenCalled()
  next(snapshot(['old', 'pending'], false, true))
  next(snapshot(['old', 'cached'], true))
  expect(earned).not.toHaveBeenCalled()
  next(snapshot(['old', 'first', 'second']))
  expect(earned).toHaveBeenCalledExactlyOnceWith(['first', 'second'])
  next(snapshot(['old', 'first', 'second']))
  next(snapshot(['old']))
  next(snapshot(['old', 'first', 'second']))
  expect(earned).toHaveBeenCalledTimes(1)
  listen.mock.calls[0][3]()
  expect(error).toHaveBeenCalledOnce()
  unsubscribe()
  expect(stop).toHaveBeenCalledOnce()
})

test('another account establishes its own baseline', () => {
  const earned = vi.fn()
  subscribeToBadgeAwards('another-owner', earned, vi.fn())
  expect(listen.mock.calls[0][0]).toBe('users/another-owner/badges')
  const next = listen.mock.calls[0][2]
  next(snapshot(['existing']))
  next(snapshot(['existing', 'new']))
  expect(earned).toHaveBeenCalledExactlyOnceWith(['new'])
})


const trailSnapshot = (completedStopIds: unknown, fromCache = false, hasPendingWrites = false) => ({
  docs: [{ id: 'trail-classics', data: () => ({ completedStopIds }) }], metadata: { fromCache, hasPendingWrites },
})

test('committed trail progress celebrates only new valid checkpoints and allows a fresh trail run', () => {
  const completed = vi.fn()
  const failure = vi.fn()
  const unsubscribe = subscribeToTrailStops('owner', completed, failure)
  expect(listen.mock.calls[0][0]).toBe('users/owner/userTrails')
  const next = listen.mock.calls[0][2]
  next(trailSnapshot([], true))
  next(trailSnapshot(['stop-1']))
  expect(completed).not.toHaveBeenCalled()
  next(trailSnapshot(['stop-1', 'stop-2'], true))
  next(trailSnapshot(['stop-1', 'stop-2'], false, true))
  expect(completed).not.toHaveBeenCalled()
  next(trailSnapshot(['stop-1', 'stop-2']))
  expect(completed).toHaveBeenCalledExactlyOnceWith([{ trailId: 'trail-classics', stopId: 'stop-2' }])
  next(trailSnapshot(['stop-1', 'stop-2']))
  expect(completed).toHaveBeenCalledTimes(1)
  next(trailSnapshot(['stop-1', 'stop-2', 'stop-3', 'unknown-stop']))
  expect(completed).toHaveBeenLastCalledWith([{ trailId: 'trail-classics', stopId: 'stop-3' }])
  next(trailSnapshot([]))
  next(trailSnapshot(['stop-1']))
  expect(completed).toHaveBeenLastCalledWith([{ trailId: 'trail-classics', stopId: 'stop-1' }])
  expect(completed).toHaveBeenCalledTimes(3)
  listen.mock.calls[0][3]()
  expect(failure).toHaveBeenCalledOnce()
  unsubscribe()
  expect(stop).toHaveBeenCalledOnce()
})

test('new trail records after an empty baseline celebrate, while malformed and unknown records never do', () => {
  const completed = vi.fn()
  subscribeToTrailStops('another-owner', completed, vi.fn())
  expect(listen.mock.calls[0][0]).toBe('users/another-owner/userTrails')
  const next = listen.mock.calls[0][2]
  next({ docs: [], metadata: { fromCache: false, hasPendingWrites: false } })
  next(trailSnapshot([42]))
  next({ docs: [{ id: 'unknown-trail', data: () => ({ completedStopIds: ['stop-1'] }) }], metadata: { fromCache: false, hasPendingWrites: false } })
  expect(completed).not.toHaveBeenCalled()
  next(trailSnapshot(['stop-1', 'stop-2']))
  expect(completed).toHaveBeenCalledExactlyOnceWith([
    { trailId: 'trail-classics', stopId: 'stop-1' }, { trailId: 'trail-classics', stopId: 'stop-2' },
  ])
})
