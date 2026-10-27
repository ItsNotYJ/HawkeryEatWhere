import type { CentreRecord, DatasetSource } from './models'
import { isCentre, isSource } from './validate'

export type LocationCategory = 'hawkers' | 'budget' | 'supermarkets'

type Page = { records: CentreRecord[]; sources: DatasetSource[]; page: number; pages: number }

// Reject malformed pages and expired retrievals. Publisher dates are displayed separately from retrieval freshness.
export function parseGoWherePage(body: unknown, now = Date.now()): Page {
  const data = body as Page | null
  if (!data || !Array.isArray(data.records) || data.records.length > 3000 || !data.records.every((row) => isCentre(row) &&
    row.id.startsWith('gw_') && row.centreType !== 'hawker centre' && typeof row.budgetMeal === 'boolean') ||
    !Array.isArray(data.sources) || data.sources.length !== 2 || !data.sources.every((source) => isSource(source) &&
      source.url === 'https://www.gowhere.gov.sg/cdcvouchers' &&
      Number.isFinite(Date.parse(source.lastUpdatedAt)) && Number.isFinite(Date.parse(source.fetchedAt)) &&
      now - Date.parse(source.fetchedAt) < 86400000 && Date.parse(source.fetchedAt) <= now + 60000) ||
    data.sources[0].datasetId !== 'gowhere_merchants' || data.sources[1].datasetId !== 'gowhere_supermarkets' ||
    !Number.isInteger(data.pages) || data.pages < 1 || data.pages > 100 ||
    !Number.isInteger(data.page) || data.page < 0 || data.page >= data.pages) throw new Error('Invalid GoWhere response')
  return data
}

let freshRecords: CentreRecord[] | null = null
let freshUntil = 0

// Load paginated public listings and attach their own source metadata. Abort and network errors propagate for retry.
export async function loadGoWhere(signal?: AbortSignal): Promise<CentreRecord[]> {
  signal?.throwIfAborted()
  if (freshRecords && Date.now() < freshUntil) return freshRecords
  async function read(page: number) {
    const response = await fetch(`/api/gowhere-data?page=${page}`, { signal, headers: { accept: 'application/json' } })
    if (!response.ok) throw new Error('GoWhere unavailable')
    const data = parseGoWherePage(await response.json())
    if (data.page !== page) throw new Error('Invalid GoWhere page')
    return data
  }
  const first = await read(0)
  const pages = [first, ...await Promise.all(Array.from({ length: first.pages - 1 }, (_, index) => read(index + 1)))]
  const records = pages.flatMap((page) => page.records.map((record) => ({
    ...record, source: page.sources[record.centreType === 'supermarket' ? 1 : 0],
  })))
  if (records.length === 0) throw new Error('Empty GoWhere response')
  if (new Set(records.map((record) => record.id)).size !== records.length) throw new Error('Duplicate GoWhere location')
  signal?.throwIfAborted()
  freshRecords = records
  freshUntil = records.reduce((earliest, record) => Math.min(earliest, Date.parse(record.source!.fetchedAt) + 86400000), Infinity)
  return records
}

// Keep NEA centres and individual merchant units separate even when they share an address.
export function categoryLocations(records: CentreRecord[], category: LocationCategory, includeMerchants: boolean): CentreRecord[] {
  return records.filter((record) => category === 'budget' ? record.budgetMeal === true :
    category === 'supermarkets' ? record.centreType === 'supermarket' :
      record.centreType === 'hawker centre' || (includeMerchants && record.centreType === 'hawker or heartland merchant'))
}
