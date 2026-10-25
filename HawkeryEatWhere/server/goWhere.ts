import { gunzipSync } from 'node:zlib'
import type { CentreRecord, DatasetSource } from '../src/lib/centreData/models.ts'

export const GOWHERE_URL = 'https://www.gowhere.gov.sg/cdcvouchers'
export const GOWHERE_FEEDS = [
  'https://prd-tmp.cdn.gowhere.gov.sg/assets/cdcvouchersgowhere/data.gzip?v=2',
  'https://prd-tmp.cdn.gowhere.gov.sg/assets/cdcvouchersgowhere/data_supermarket.json?v=2',
] as const
export const GOWHERE_TTL_MS = 24 * 60 * 60 * 1000
export const GOWHERE_PAGE_SIZE = 3000

export type GoWhereData = { records: CentreRecord[]; sources: DatasetSource[] }

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Validate one public feed. A malformed row rejects the feed instead of inventing CDC eligibility.
export function parseGoWhereFeed(body: unknown, supermarket: boolean, fetchedAt: string): GoWhereData {
  if (!object(body) || typeof body.lastUpdated !== 'string' || !Number.isFinite(Date.parse(`${body.lastUpdated} UTC`)) || !Array.isArray(body.locations) || body.locations.length === 0) {
    throw new Error('Invalid GoWhere dataset')
  }
  const records = body.locations.flatMap((row): CentreRecord[] => {
    if (!object(row) || typeof row.id !== 'string' || !/^[A-Za-z0-9_-]{1,90}$/.test(row.id) ||
      typeof row.name !== 'string' || !row.name.trim() || typeof row.address !== 'string' ||
      typeof row.postalCode !== 'string' || !/^\d{6}$/.test(row.postalCode) ||
      row.type !== (supermarket ? 'SUPERMARKET' : 'HAWKER_HEARTLAND_MERCHANT')) throw new Error('Invalid GoWhere location')
    // A few source rows have null or zero coordinates. Omit these rather than place invented pins.
    if (typeof row.LAT !== 'number' || !Number.isFinite(row.LAT) || row.LAT < 1 || row.LAT > 1.6 ||
      typeof row.LON !== 'number' || !Number.isFinite(row.LON) || row.LON < 103.5 || row.LON > 104.5) return []
    const secondary = object(row.filters) && object(row.filters.secondary) ? row.filters.secondary : null
    if (secondary && typeof secondary.budgetmeal !== 'boolean') throw new Error('Invalid budget meal flag')
    return [{
      id: `gw_${supermarket ? 's' : 'm'}_${row.id}`, name: row.name, address: row.address,
      postalCode: row.postalCode, latitude: row.LAT, longitude: row.LON,
      centreType: supermarket ? 'supermarket' : 'hawker or heartland merchant',
      stallCount: null, status: null, photoUrl: null,
      budgetMeal: secondary?.budgetmeal === true,
    }]
  })
  if (records.length === 0) throw new Error('No mapped GoWhere locations')
  if (new Set(records.map((row) => row.id)).size !== records.length) throw new Error('Duplicate GoWhere location')
  return { records, sources: [{
    datasetId: supermarket ? 'gowhere_supermarkets' : 'gowhere_merchants',
    url: GOWHERE_URL, lastUpdatedAt: new Date(Date.parse(`${body.lastUpdated} UTC`)).toISOString(), fetchedAt,
  }] }
}

// Read both GoWhere feeds with a bounded timeout. Gzip files may also arrive with HTTP decompression already applied.
export async function fetchGoWhere(fetcher: typeof fetch = fetch): Promise<GoWhereData> {
  const fetchedAt = new Date().toISOString()
  const feeds = await Promise.all(GOWHERE_FEEDS.map(async (url, index) => {
    const response = await fetcher(url, { signal: AbortSignal.timeout(15000) })
    if (!response.ok) throw new Error('GoWhere unavailable')
    const bytes = Buffer.from(await response.arrayBuffer())
    const text = (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).toString('utf8')
    return parseGoWhereFeed(JSON.parse(text), index === 1, fetchedAt)
  }))
  return { records: feeds.flatMap((feed) => feed.records), sources: feeds.flatMap((feed) => feed.sources) }
}

let cache: { expiresAt: number; data: GoWhereData } | null = null
let pending: Promise<GoWhereData> | null = null

// Reuse a successful read for 24 hours per server instance and share concurrent requests. Failed refreshes never serve expired records.
export async function getGoWhere(): Promise<GoWhereData> {
  if (cache && Date.now() < cache.expiresAt) return cache.data
  if (!pending) pending = fetchGoWhere().then((data) => {
    cache = { expiresAt: Date.parse(data.sources[0].fetchedAt) + GOWHERE_TTL_MS, data }
    return data
  }).finally(() => { pending = null })
  return pending
}
