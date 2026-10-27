import { expect, test, vi } from 'vitest'
import { createOneMapRouter, decodeRouteGeometry, parseOneMapRoute } from '../functions/src/oneMapRouting'
import { isRouteRequest } from '../src/lib/routing'

// Official OneMap walking example, with no credentials or personal coordinates.
const sample = {
  status: 0, route_geometry: '{u`GktxxR?G',
  route_summary: { total_distance: 5, total_time: 3 },
  route_instructions: [['Left', '', 5, '1.319498,103.842142', 3, '5m', 'East', 'North', 'walking', 'Head East']],
}
const request = { start: { latitude: 1.32, longitude: 103.84 }, end: { latitude: 1.33, longitude: 103.85 }, mode: 'walk' as const }
const credentials = () => ({ email: 'test@example.invalid', password: 'test-only-password' })
const token = () => new Response(JSON.stringify({ access_token: 'test-only-token', expiry_timestamp: Math.floor(Date.now() / 1000) + 3600 }))
const result = () => new Response(JSON.stringify(sample))

test('validates Singapore inputs and supported modes', () => {
  expect(isRouteRequest(request)).toBe(true)
  for (const input of [null, {}, { ...request, mode: 'pt' }, { ...request, start: { latitude: NaN, longitude: 103.8 } }, { ...request, end: { latitude: '1.3', longitude: 103.8 } }, { ...request, end: { latitude: 52, longitude: 0 } }]) {
    expect(isRouteRequest(input)).toBe(false)
  }
})

test('parses the official geometry and written instructions without HTML rendering', () => {
  const route = parseOneMapRoute(sample)
  expect(route.points).toEqual([[1.3195, 103.84214], [1.3195, 103.84218]])
  expect(route.steps[0]).toEqual({ instruction: 'Head East', distance: 5, location: { latitude: 1.319498, longitude: 103.842142 } })
  expect(route.duration).toBe(3)
  expect(route.distance).toBe(5)
})

test('rejects incomplete geometry, missing steps, invalid metrics and no route', () => {
  for (const geometry of ['', '~', '~~~~~~~', 42, '_p~iF~ps|U_ulLnnqC']) expect(() => decodeRouteGeometry(geometry)).toThrow()
  expect(() => parseOneMapRoute({ ...sample, status: 207 })).toThrow('no_route')
  expect(() => parseOneMapRoute({ ...sample, route_summary: { total_distance: -1, total_time: 5 } })).toThrow('invalid_data')
  expect(() => parseOneMapRoute({ ...sample, route_instructions: [] })).toThrow('invalid_data')
  expect(() => parseOneMapRoute({ ...sample, route_instructions: [['Head', '', 5, 'not coordinates']] })).toThrow('invalid_data')
})

test('keeps credentials server side, shares token fetch and sends only route inputs upstream', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(token()).mockImplementation(async () => result())
  const route = createOneMapRouter(credentials, fetcher)
  await Promise.all([route(request), route({ ...request, mode: 'drive' })])
  expect(fetcher).toHaveBeenCalledTimes(3)
  expect(fetcher.mock.calls.filter(([url]) => String(url).includes('getToken'))).toHaveLength(1)
  const [url, options] = fetcher.mock.calls[1]
  expect(String(url)).toContain('start=1.32%2C103.84')
  expect(String(url)).not.toContain('password')
  expect(options?.headers).toEqual({ Authorization: 'test-only-token' })
  expect(JSON.stringify(await route(request))).not.toContain('test-only-token')
})

test('refreshes an expired token once after 401 and bounds repeated failures', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(token()).mockResolvedValueOnce(new Response('', { status: 401 })).mockResolvedValueOnce(token()).mockResolvedValueOnce(result())
  expect((await createOneMapRouter(credentials, fetcher)(request)).distance).toBe(5)
  expect(fetcher).toHaveBeenCalledTimes(4)
  const denied = vi.fn<typeof fetch>().mockImplementation(async (url) => String(url).includes('getToken') ? token() : new Response('', { status: 401 }))
  await expect(createOneMapRouter(credentials, denied)(request)).rejects.toThrow('unavailable')
  expect(denied).toHaveBeenCalledTimes(4)
})

test('rate limits and timeouts become safe failures without upstream text', async () => {
  const busy = vi.fn<typeof fetch>().mockResolvedValue(new Response('secret upstream detail', { status: 429 }))
  await expect(createOneMapRouter(credentials, busy)(request)).rejects.toThrow('rate_limited')
  const timeout = vi.fn<typeof fetch>().mockRejectedValue(new Error('secret upstream detail'))
  await expect(createOneMapRouter(credentials, timeout)(request)).rejects.toThrow('unavailable')
})

test('callable rejects signed out requests and invalid inputs before token access', async () => {
  const { getOneMapRoute } = await import('../functions/src/routing')
  await expect(getOneMapRoute.run({ data: request } as never)).rejects.toMatchObject({ code: 'unauthenticated' })
  await expect(getOneMapRoute.run({ data: { ...request, mode: 'bad' }, auth: { uid: 'test-user' } } as never)).rejects.toMatchObject({ code: 'invalid-argument' })
})
