import { beforeEach, expect, test, vi } from 'vitest'
import { httpsCallable } from 'firebase/functions'
import { auth } from '../src/lib/firebase'
import { clearDirectionsCache, getDirections } from '../src/features/search/directions'

vi.mock('../src/lib/firebase', () => ({ firebaseApp: {}, auth: { currentUser: null } }))
vi.mock('firebase/functions', () => ({ getFunctions: vi.fn(() => ({})), httpsCallable: vi.fn() }))
const request = { start: { latitude: 1.3, longitude: 103.8 }, end: { latitude: 1.31, longitude: 103.81 }, mode: 'walk' as const }
beforeEach(() => { clearDirectionsCache(); vi.mocked(httpsCallable).mockReset(); Object.assign(auth!, { currentUser: null }) })

test('requires valid Singapore coordinates and an authenticated session', async () => {
  await expect(getDirections({ ...request, end: { latitude: NaN, longitude: 103.8 } })).rejects.toThrow('Singapore')
  await expect(getDirections(request)).rejects.toThrow('Sign in')
  expect(httpsCallable).not.toHaveBeenCalled()
})

test('uses the authenticated callable and returns only its route data', async () => {
  Object.assign(auth!, { currentUser: { uid: 'test-user' } })
  const route = { points: [], steps: [], duration: 30, distance: 50 }
  const call = vi.fn().mockResolvedValue({ data: route })
  vi.mocked(httpsCallable).mockReturnValue(call)
  expect(await getDirections(request)).toEqual(route)
  expect(httpsCallable).toHaveBeenCalledWith({}, 'getOneMapRoute', { timeout: 45000 })
  expect(call).toHaveBeenCalledWith(request)
})

test('maps service errors without exposing arbitrary upstream details', async () => {
  Object.assign(auth!, { currentUser: { uid: 'test-user' } })
  for (const [code, message] of [['functions/unauthenticated', 'session expired'], ['functions/resource-exhausted', 'OneMap is busy'], ['functions/not-found', 'No route'], ['functions/internal', 'unavailable']]) {
    vi.mocked(httpsCallable).mockReturnValue(vi.fn().mockRejectedValue({ code, message: 'secret upstream text' }))
    await expect(getDirections(request)).rejects.toThrow(message)
  }
})


test('reuses concurrent and completed routes but separates mode, destination and owner', async () => {
  Object.assign(auth!, { currentUser: { uid: 'test-user' } })
  const route = { points: [[1.3, 103.8]], steps: [], duration: 30, distance: 50 }
  const call = vi.fn().mockResolvedValue({ data: route })
  vi.mocked(httpsCallable).mockReturnValue(call)
  expect(await Promise.all([getDirections(request), getDirections({ ...request })])).toEqual([route, route])
  await getDirections(request)
  expect(call).toHaveBeenCalledTimes(1)
  await getDirections({ ...request, mode: 'drive' })
  await getDirections({ ...request, end: { latitude: 1.32, longitude: 103.82 } })
  Object.assign(auth!, { currentUser: { uid: 'another-user' } })
  await getDirections(request)
  expect(call).toHaveBeenCalledTimes(4)
  Object.assign(auth!, { currentUser: null })
  await expect(getDirections(request)).rejects.toThrow('Sign in')
})

test('expires routes by mode, retries failures and clears session geometry', async () => {
  Object.assign(auth!, { currentUser: { uid: 'test-user' } })
  const clock = vi.spyOn(Date, 'now').mockReturnValue(0)
  const call = vi.fn().mockResolvedValue({ data: { points: [], steps: [], duration: 30, distance: 50 } })
  vi.mocked(httpsCallable).mockReturnValue(call)
  try {
    for (const [mode, ttl] of [['walk', 86400000], ['drive', 900000], ['pt', 60000]] as const) {
      clearDirectionsCache()
      clock.mockReturnValue(0)
      await getDirections({ ...request, mode })
      const count = call.mock.calls.length
      clock.mockReturnValue(ttl - 1)
      await getDirections({ ...request, mode })
      expect(call).toHaveBeenCalledTimes(count)
      clock.mockReturnValue(ttl)
      await getDirections({ ...request, mode })
      expect(call).toHaveBeenCalledTimes(count + 1)
    }
    clearDirectionsCache()
    call.mockRejectedValueOnce({ code: 'functions/internal' })
    await expect(getDirections(request)).rejects.toThrow('unavailable')
    await expect(getDirections(request)).resolves.toBeTruthy()
    const count = call.mock.calls.length
    clearDirectionsCache()
    await getDirections(request)
    expect(call).toHaveBeenCalledTimes(count + 1)
  } finally { clock.mockRestore() }
})
