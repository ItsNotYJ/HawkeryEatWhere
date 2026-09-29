import { afterEach, expect, test, vi } from 'vitest'
import { closuresByCentreId, fetchCentres, fetchClosures, type CentreRecord, type ClosureRecord } from '../server/dataGovSg'

afterEach(() => vi.unstubAllEnvs())

function replies(...responses: Array<object | number>) {
  const calls: Array<{ url: string; key: string | undefined }> = []
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), key: new Headers(init?.headers).get('x-api-key') ?? undefined })
    const next = responses.shift()
    if (next === undefined) throw new Error('Unexpected request')
    return typeof next === 'number' ? new Response(null, { status: next }) : Response.json(next)
  }) as unknown as typeof fetch
  return { fetcher, calls }
}

test('centre download maps stable IDs and keeps the key off the file request', async () => {
  vi.stubEnv('DATA_GOV_SG_API_KEY', 'server-secret')
  const { fetcher, calls } = replies(
    { code: 0, data: { url: 'https://storage.data.gov.sg/centres.geojson' } },
    { type: 'FeatureCollection', features: [{
      type: 'Feature', geometry: { type: 'Point', coordinates: [103.8, 1.3] },
      properties: { OBJECTID: 119477, NAME: 'Commonwealth Crescent Market', ADDRESS_MYENV: '31, Commonwealth Crescent, Singapore 149644', ADDRESSPOSTALCODE: '149644', NUMBER_OF_COOKED_FOOD_STALLS: 39, STATUS: 'Existing', PHOTOURL: 'http://www.nea.gov.sg/photo.jpg' },
    }] },
    { code: 0, data: { datasetId: 'd_4a086da0a5553be1d89383cd90d07ecd', lastUpdatedAt: '2026-09-21T00:00:00Z' } },
  )
  const result = await fetchCentres(fetcher)
  expect(result.records[0]).toMatchObject({ id: 'nea_119477', postalCode: '149644', latitude: 1.3, longitude: 103.8, stallCount: 39, photoUrl: 'https://www.nea.gov.sg/photo.jpg' })
  expect(result.source.lastUpdatedAt).toBe('2026-09-21T00:00:00.000Z')
  expect(calls.map((call) => call.key)).toEqual(['server-secret', undefined, 'server-secret'])
})

test('closure search follows pages and leaves unconfirmed dates unclaimed', async () => {
  const row = {
    _id: 1,
    name: 'Adam Road Food Centre', address_myenv: '2, Adam Road, Singapore 289876',
    q1_cleaningstartdate: '30/3/2026', q1_cleaningenddate: '31/3/2026', remarks_q1: 'nil',
    q2_cleaningstartdate: 'TBC', q2_cleaningenddate: 'TBC',
    other_works_startdate: 'NA', other_works_enddate: 'NA',
  }
  const { fetcher, calls } = replies(
    { success: true, result: { total: 2, records: [row] } },
    { success: true, result: { total: 2, records: [{ ...row, _id: 2, name: 'Another Centre', q1_cleaningenddate: 'NA' }] } },
    { code: 0, data: { datasetId: 'd_bda4baa634dd1cc7a6c7cad5f19e2d68', lastUpdatedAt: '2026-09-21T00:00:00Z' } },
  )
  const result = await fetchClosures(fetcher)
  expect(result.records).toHaveLength(2)
  expect(result.records[0]).toMatchObject({ postalCode: '289876', hasUnconfirmedDates: true,
    periods: [{ startDate: '2026-03-30', endDate: '2026-03-31', reason: 'cleaning', remarks: null }] })
  expect(result.records[1].periods[0]).toMatchObject({ startDate: '2026-03-30', endDate: null })
  expect(calls[1].url).toContain('offset=1')
})

test('closure matching leaves ambiguous and missing postal codes unresolved', () => {
  const centre = (id: string, code: string | null): CentreRecord => ({ id, postalCode: code, name: id, address: null, latitude: 1.3, longitude: 103.8, centreType: 'hawker centre', stallCount: null, status: null, photoUrl: null })
  const closure = (code: string | null): ClosureRecord => ({ name: 'Centre', address: 'Address', postalCode: code, periods: [], hasUnconfirmedDates: false })
  const linked = closuresByCentreId(
    [centre('nea_1', '123456'), centre('nea_2', '222222'), centre('nea_3', '222222'), centre('nea_4', null)],
    [closure('123456'), closure('222222'), closure(null)],
  )
  expect([...linked.keys()]).toEqual(['nea_1'])
})

test('rate limits and invalid dates fail instead of producing current closure status', async () => {
  const limited = replies(429)
  await expect(fetchClosures(limited.fetcher)).rejects.toMatchObject({ kind: 'rate_limited' })
  const invalid = replies({ success: true, result: { total: 1, records: [{
    _id: 1, name: 'Adam Road Food Centre', address_myenv: 'Singapore 289876',
    q1_cleaningstartdate: '31/2/2026', q1_cleaningenddate: '31/2/2026',
  }] } })
  await expect(fetchClosures(invalid.fetcher)).rejects.toMatchObject({ kind: 'invalid_data' })
})
