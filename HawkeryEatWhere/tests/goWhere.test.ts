import { expect, test, vi } from 'vitest'
import { gzipSync } from 'node:zlib'
import { fetchGoWhere, getGoWhere, parseGoWhereFeed } from '../server/goWhere'
import { categoryLocations, loadGoWhere, parseGoWherePage } from '../src/lib/centreData/goWhere'
import handler from '../api/gowhere-data'

const now = new Date().toISOString()
const merchant = { id: 'merchant_1', name: 'Rice stall', address: '1 Example Road #01-01', postalCode: '123456', LAT: 1.3, LON: 103.8, type: 'HAWKER_HEARTLAND_MERCHANT', filters: { secondary: { budgetmeal: true } } }
const supermarket = { ...merchant, id: '1', type: 'SUPERMARKET', filters: {} }
const feed = (row = merchant) => ({ lastUpdated: '24 Oct 2026', locations: [row] })

test('normalizes both feeds and keeps colocated merchants distinct from NEA centres', () => {
  const data = parseGoWhereFeed(feed(), false, now)
  const store = parseGoWhereFeed(feed(supermarket), true, now).records[0]
  expect(data.records[0]).toMatchObject({ id: 'gw_m_merchant_1', budgetMeal: true })
  const nea = { ...data.records[0], id: 'nea_1', centreType: 'hawker centre' as const, budgetMeal: undefined }
  const records = [nea, ...data.records, store]
  expect(categoryLocations(records, 'hawkers', false)).toEqual([nea])
  expect(categoryLocations(records, 'hawkers', true)).toEqual([nea, data.records[0]])
  expect(categoryLocations(records, 'budget', false)).toEqual(data.records)
  expect(categoryLocations(records, 'supermarkets', false)).toEqual([store])
})

test('rejects bad coordinates, unsafe IDs, incorrect types, duplicate rows and invalid flags', () => {
  for (const changes of [{ id: '../bad' }, { postalCode: 'bad' }, { type: 'OTHER' }, { filters: { secondary: { budgetmeal: 'yes' } } }]) {
    expect(() => parseGoWhereFeed(feed({ ...merchant, ...changes } as typeof merchant), false, now)).toThrow()
  }
  expect(() => parseGoWhereFeed({ ...feed(), locations: [merchant, merchant] }, false, now)).toThrow()
})

test('omits unlocated source rows without losing valid locations', () => {
  const data = parseGoWhereFeed({ ...feed(), locations: [merchant, { ...merchant, id: 'missing', LAT: null }] }, false, now)
  expect(data.records).toHaveLength(1)
})

test('reads gzip and plain JSON feeds and reports upstream failures', async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(new Response(gzipSync(JSON.stringify(feed())))).mockResolvedValueOnce(Response.json(feed(supermarket)))
  expect((await fetchGoWhere(fetcher)).records).toHaveLength(2)
  await expect(fetchGoWhere(vi.fn().mockResolvedValue(new Response('', { status: 503 })))).rejects.toThrow()
})

test('validates retrieval freshness and page metadata, then attaches each dataset source', async () => {
  const data = parseGoWhereFeed(feed(), false, now)
  const sources = [...data.sources, ...parseGoWhereFeed(feed(supermarket), true, now).sources]
  const page = { ...data, sources, page: 0, pages: 1 }
  expect(parseGoWherePage(page).records).toHaveLength(1)
  expect(() => parseGoWherePage(page, Date.parse(now) + 86400000)).toThrow()
  expect(() => parseGoWherePage({ ...page, pages: 200 })).toThrow()
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(page)))
  try {
    const first = await loadGoWhere()
    expect(first[0].source).toEqual(sources[0])
    expect(await loadGoWhere()).toBe(first)
    expect(fetch).toHaveBeenCalledTimes(1)
    const controller = new AbortController()
    controller.abort()
    await expect(loadGoWhere(controller.signal)).rejects.toThrow()
  } finally { vi.unstubAllGlobals() }
})

test('endpoint rejects invalid page input before reading upstream', async () => {
  const status = vi.fn().mockReturnValue({ json: vi.fn() })
  await handler({ url: '/api/gowhere-data?page=-1' }, { setHeader: vi.fn(), status })
  expect(status).toHaveBeenCalledWith(400)
})


test('shares concurrent reads, refreshes after 24 hours and refuses expired data after upstream failure', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(now))
  const fetcher = vi.fn(async (url: string) => Response.json(feed(url.includes('supermarket') ? supermarket : merchant)))
  vi.stubGlobal('fetch', fetcher)
  try {
    await Promise.all([getGoWhere(), getGoWhere()])
    expect(fetcher).toHaveBeenCalledTimes(2)
    vi.setSystemTime(Date.parse(now) + 86399000)
    await getGoWhere()
    expect(fetcher).toHaveBeenCalledTimes(2)
    vi.setSystemTime(Date.parse(now) + 86400001)
    fetcher.mockRejectedValue(new Error('withdrawn'))
    await expect(getGoWhere()).rejects.toThrow('withdrawn')
  } finally { vi.useRealTimers(); vi.unstubAllGlobals() }
})
