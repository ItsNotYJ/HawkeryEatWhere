// Serverless endpoint tests. The adapter fetcher is injected, so nothing here touches
// the network. Each adapter error kind must reach the client as one typed body and status.
import { expect, test } from 'vitest'
import { buildCentreDataResponse } from '../server/centreDataPayload'

const CENTRES_ID = 'd_4a086da0a5553be1d89383cd90d07ecd'
const CLOSURES_ID = 'd_bda4baa634dd1cc7a6c7cad5f19e2d68'

const geojson = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [103.8469, 1.2799] },
      properties: {
        OBJECTID: 1,
        NAME: 'Amoy Street Food Centre',
        ADDRESS_MYENV: '7 Maxwell Road, Singapore 069111',
        ADDRESSPOSTALCODE: '069111',
        NUMBER_OF_COOKED_FOOD_STALLS: 132,
        STATUS: 'Existing',
        PHOTOURL: 'https://www.nea.gov.sg/photo.jpg',
      },
    },
  ],
}

const closureRow = {
  _id: 1,
  name: 'Amoy Street Food Centre',
  address_myenv: '7 Maxwell Road, Singapore 069111',
  q1_cleaningstartdate: '30/3/2026',
  q1_cleaningenddate: '31/3/2026',
  other_works_startdate: 'NA',
  other_works_enddate: 'NA',
}

// Route by URL because the endpoint reads both datasets in one discovery pass.
function successFetcher() {
  return (async (input: RequestInfo | URL) => {
    const url = String(input)

    if (url.includes('/poll-download')) {
      return Response.json({ code: 0, data: { url: 'https://storage.data.gov.sg/centres.geojson' } })
    }
    if (url.includes('centres.geojson')) return Response.json(geojson)
    if (url.includes('datastore_search')) {
      return Response.json({ success: true, result: { total: 1, records: [closureRow] } })
    }
    if (url.includes(`${CENTRES_ID}/metadata`)) {
      return Response.json({ code: 0, data: { datasetId: CENTRES_ID, lastUpdatedAt: '2026-09-21T00:00:00Z' } })
    }
    if (url.includes(`${CLOSURES_ID}/metadata`)) {
      return Response.json({ code: 0, data: { datasetId: CLOSURES_ID, lastUpdatedAt: '2026-09-22T00:00:00Z' } })
    }

    throw new Error(`Unexpected request ${url}`)
  }) as unknown as typeof fetch
}

test('a successful read returns centres, the closure map entries, and both sources', async () => {
  const response = await buildCentreDataResponse(successFetcher())

  expect(response.status).toBe(200)
  if (!('centres' in response.body)) throw new Error('expected a payload')

  expect(response.body.centres[0]).toMatchObject({
    id: 'nea_1',
    postalCode: '069111',
    latitude: 1.2799,
    longitude: 103.8469,
  })
  expect(response.body.closuresByCentreId).toHaveLength(1)
  expect(response.body.closuresByCentreId[0][0]).toBe('nea_1')
  expect(response.body.centresSource.datasetId).toBe(CENTRES_ID)
  expect(response.body.closuresSource.datasetId).toBe(CLOSURES_ID)
  expect(response.body.centresSource.lastUpdatedAt).toBe('2026-09-21T00:00:00.000Z')
})

test('a rate limit maps to the rate limited body and 429', async () => {
  const response = await buildCentreDataResponse(
    (async () => new Response(null, { status: 429 })) as unknown as typeof fetch,
  )

  expect(response.status).toBe(429)
  expect(response.body).toEqual({ error: { kind: 'rate_limited' } })
})

test('an unreadable dataset maps to invalid data and 502', async () => {
  const response = await buildCentreDataResponse(
    (async () => Response.json({ unexpected: true })) as unknown as typeof fetch,
  )

  expect(response.status).toBe(502)
  expect(response.body).toEqual({ error: { kind: 'invalid_data' } })
})

test('a non typed failure maps to unavailable and 503', async () => {
  const response = await buildCentreDataResponse(
    (async () => {
      throw new TypeError('fetch failed')
    }) as unknown as typeof fetch,
  )

  expect(response.status).toBe(503)
  expect(response.body).toEqual({ error: { kind: 'unavailable' } })
})
