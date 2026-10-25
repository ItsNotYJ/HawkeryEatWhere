import { beforeEach, expect, test, vi } from 'vitest'
import { httpsCallable } from 'firebase/functions'
import { auth } from '../src/lib/firebase'
import { getDirections } from '../src/features/search/directions'

vi.mock('../src/lib/firebase', () => ({ firebaseApp: {}, auth: { currentUser: null } }))
vi.mock('firebase/functions', () => ({ getFunctions: vi.fn(() => ({})), httpsCallable: vi.fn() }))
const request = { start: { latitude: 1.3, longitude: 103.8 }, end: { latitude: 1.31, longitude: 103.81 }, mode: 'walk' as const }
beforeEach(() => { vi.mocked(httpsCallable).mockReset(); Object.assign(auth!, { currentUser: null }) })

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
