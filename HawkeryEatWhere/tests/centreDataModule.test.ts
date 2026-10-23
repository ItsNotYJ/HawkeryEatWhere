// Centre Data Access Module tests. The endpoint is mocked, so these cover payload
// validation, error mapping, the provider switch, and the centre lookup seam.
import fc from 'fast-check'
import { afterEach, expect, test, vi } from 'vitest'
import { CentreDataError } from '../src/lib/centreData/centreData'
import { httpCentreData } from '../src/lib/centreData/http'
import type { CentreRecord, ClosureRecord, DatasetSource } from '../src/lib/centreData/models'
import { getCentreData } from '../src/lib/centreData/provider'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const centre: CentreRecord = {
  id: 'nea_1',
  name: 'Amoy Street Food Centre',
  address: null,
  postalCode: '069111',
  latitude: 1.2799,
  longitude: 103.8469,
  centreType: 'hawker centre',
  stallCount: null,
  status: null,
  photoUrl: null,
}

const closure: ClosureRecord = {
  name: 'Amoy Street Food Centre',
  address: '7 Maxwell Road',
  postalCode: '069111',
  periods: [],
  hasUnconfirmedDates: false,
}

function source(datasetId: string): DatasetSource {
  return {
    datasetId,
    url: 'https://data.gov.sg',
    lastUpdatedAt: '2026-10-19T00:00:00.000Z',
    fetchedAt: '2026-10-19T00:00:00.000Z',
  }
}

function validPayload() {
  return {
    centres: [centre],
    closuresByCentreId: [['nea_1', closure]],
    centresSource: source('centres'),
    closuresSource: source('closures'),
  }
}

function fetchReturning(response: Response | (() => never)): typeof fetch {
  return (async () => {
    if (typeof response === 'function') response()
    return response as Response
  }) as unknown as typeof fetch
}

test('a valid payload becomes discovery data with the closure map rebuilt', async () => {
  vi.stubGlobal('fetch', fetchReturning(Response.json(validPayload())))

  const data = await httpCentreData.fetchDiscoveryData()

  expect(data.centres).toHaveLength(1)
  expect(data.closuresByCentreId.get('nea_1')).toMatchObject({ postalCode: '069111' })
  expect(data.centresSource.datasetId).toBe('centres')
})

test('an endpoint error body keeps its kind', async () => {
  vi.stubGlobal(
    'fetch',
    fetchReturning(Response.json({ error: { kind: 'rate_limited' } }, { status: 429 })),
  )

  await expect(httpCentreData.fetchDiscoveryData()).rejects.toMatchObject({ kind: 'rate_limited' })
})

test('a malformed payload is rejected as invalid data', async () => {
  vi.stubGlobal('fetch', fetchReturning(Response.json({ centres: [{ id: 1 }] })))

  await expect(httpCentreData.fetchDiscoveryData()).rejects.toMatchObject({ kind: 'invalid_data' })
})

test('a network failure is reported as unavailable', async () => {
  vi.stubGlobal('fetch', fetchReturning(() => {
    throw new TypeError('fetch failed')
  }))

  const failure = await httpCentreData.fetchDiscoveryData().catch((error: unknown) => error)

  expect(failure).toBeInstanceOf(CentreDataError)
  expect(failure).toMatchObject({ kind: 'unavailable' })
})

test('an aborted read rejects with the abort error instead of a data error', async () => {
  vi.stubGlobal('fetch', fetchReturning(() => {
    throw new DOMException('aborted', 'AbortError')
  }))

  await expect(httpCentreData.fetchDiscoveryData(new AbortController().signal)).rejects.toMatchObject({
    name: 'AbortError',
  })
})

test('the centre lookup resolves a known id, an unknown id, and unavailable data', async () => {
  vi.stubGlobal('fetch', fetchReturning(Response.json(validPayload())))
  await expect(httpCentreData.lookupCentre('nea_1')).resolves.toMatchObject({ id: 'nea_1' })
  await expect(httpCentreData.lookupCentre('missing')).resolves.toBeNull()

  vi.stubGlobal('fetch', fetchReturning(new Response(null, { status: 503 })))
  await expect(httpCentreData.lookupCentre('nea_1')).resolves.toBeNull()
})

test('the provider selects the stub by default and the live module when the flag is true', () => {
  expect(getCentreData()).not.toBe(httpCentreData)

  vi.stubEnv('VITE_USE_REAL_CENTRE_DATA', 'true')
  expect(getCentreData()).toBe(httpCentreData)

  // The flag is a string, so the literal "false" must not select the live endpoint.
  vi.stubEnv('VITE_USE_REAL_CENTRE_DATA', 'false')
  expect(getCentreData()).not.toBe(httpCentreData)
})

test('the stub satisfies the module interface', async () => {
  const data = await getCentreData().fetchDiscoveryData()

  expect(data.centres.length).toBeGreaterThan(0)
  expect(data.closuresByCentreId.size).toBeGreaterThan(0)
  await expect(getCentreData().lookupCentre('nea_1')).resolves.toMatchObject({ id: 'nea_1' })
  await expect(getCentreData().lookupCentre('missing')).resolves.toBeNull()
})

test('Property 9: error mapping is total over the three kinds', async () => {
  // Feature: search, Property 9: Endpoint error mapping is total over the three kinds
  // Validates: Requirements 3.5, 3.6
  await fc.assert(
    fc.asyncProperty(
      fc.constantFrom('unavailable' as const, 'rate_limited' as const, 'invalid_data' as const),
      async (kind) => {
        vi.stubGlobal('fetch', fetchReturning(Response.json({ error: { kind } }, { status: 500 })))

        const failure = await httpCentreData.fetchDiscoveryData().catch((error: unknown) => error)

        expect(failure).toBeInstanceOf(CentreDataError)
        expect(failure).toMatchObject({ kind })
      },
    ),
    { numRuns: 100 },
  )

  // Any other throw is reported as unavailable, never as an unmapped failure.
  await fc.assert(
    fc.asyncProperty(fc.string(), async (message) => {
      vi.stubGlobal('fetch', fetchReturning(() => {
        throw new Error(message)
      }))

      await expect(httpCentreData.fetchDiscoveryData()).rejects.toMatchObject({ kind: 'unavailable' })
    }),
    { numRuns: 100 },
  )
})
