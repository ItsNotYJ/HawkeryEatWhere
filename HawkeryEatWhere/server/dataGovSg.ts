const CENTRES_ID = 'd_4a086da0a5553be1d89383cd90d07ecd'
const CLOSURES_ID = 'd_bda4baa634dd1cc7a6c7cad5f19e2d68'
const METADATA_BASE = 'https://api-production.data.gov.sg/v2/public/api/datasets'

// Keep the publisher update time separate from the time this server fetched the data.
export type DatasetSource = {
  datasetId: string
  url: string
  lastUpdatedAt: string
  fetchedAt: string
}

export type Dataset<T> = { records: T[]; source: DatasetSource }

// Optional source fields stay null so callers can show available centre details.
// The centre type is the broad category of the NEA dataset, not a detailed venue type.
export type CentreRecord = {
  id: string
  name: string
  address: string | null
  postalCode: string | null
  latitude: number
  longitude: number
  centreType: 'hawker centre'
  stallCount: number | null
  status: string | null
  photoUrl: string | null
}

// A missing date means the publisher has not confirmed that end of the period.
// Period IDs identify rows in the current dataset response and are not stored in Firestore.
export type ClosurePeriod = {
  id: string
  startDate: string | null
  endDate: string | null
  reason: 'cleaning' | 'otherWorks'
  remarks: string | null
}

// Unconfirmed dates include publisher placeholders and periods with only one known date.
export type ClosureRecord = {
  name: string
  address: string
  postalCode: string | null
  periods: ClosurePeriod[]
  hasUnconfirmedDates: boolean
}

// Callers can distinguish service outages, rate limits and invalid publisher data.
export class DataGovSgError extends Error {
  readonly kind: 'unavailable' | 'rate_limited' | 'invalid_data'

  constructor(kind: DataGovSgError['kind']) {
    super(`data.gov.sg ${kind.replace('_', ' ')}`)
    this.kind = kind
  }
}

type Fetcher = typeof fetch

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) 
    throw new DataGovSgError('invalid_data')

  return value as Record<string, unknown>
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function requiredText(value: unknown): string {
  const result = text(value)
  if (!result) 
    throw new DataGovSgError('invalid_data')

  return result
}

function postalCode(value: unknown): string | null {
  // Addresses with two different postal codes cannot identify one centre safely.
  const matches = [...String(value ?? '').matchAll(/\b\d{6}\b/g)].map((match) => match[0])
  
  return new Set(matches).size === 1 ? matches[0] : null
}

function note(value: unknown): string | null {
  const result = text(value)
  
  return result && !/^(na|nil)$/i.test(result) ? result : null
}

function sourceDate(value: unknown): string {
  const date = typeof value === 'string' ? new Date(value) : new Date(NaN)
  if (Number.isNaN(date.getTime())) 
    throw new DataGovSgError('invalid_data')

  return date.toISOString()
}

// Add the key only to API requests, never to the separate GeoJSON download URL.
// Return distinct errors so a caller can offer retry without showing stale data as current.
async function getJson(url: string, fetcher: Fetcher, includeKey = true): Promise<unknown> {
  let response: Response
  try {
    response = await fetcher(url, {
      headers: includeKey && process.env.DATA_GOV_SG_API_KEY ? { 'x-api-key': process.env.DATA_GOV_SG_API_KEY } : undefined,
      signal: AbortSignal.timeout(10000),
    })
  } catch {
    throw new DataGovSgError('unavailable')
  }
  
  if (response.status === 429) 
    throw new DataGovSgError('rate_limited')

  if (!response.ok) 
    throw new DataGovSgError('unavailable')
  
    try {
    return await response.json()
  } catch {
    throw new DataGovSgError('invalid_data')
  }
}

// Read publisher metadata so the UI can cite the dataset and its last update time.
async function getSource(datasetId: string, fetcher: Fetcher): Promise<DatasetSource> {
  const payload = object(await getJson(`${METADATA_BASE}/${datasetId}/metadata`, fetcher))
  
  if (payload.code !== 0) 
    throw new DataGovSgError('invalid_data')

  const data = object(payload.data)

  if (data.datasetId !== datasetId) 
    throw new DataGovSgError('invalid_data')

  return {
    datasetId,
    url: `https://data.gov.sg/datasets/${datasetId}/view`,
    lastUpdatedAt: sourceDate(data.lastUpdatedAt),
    fetchedAt: new Date().toISOString(),
  }
}

// Use the NEA object ID for saved favourites. The stall count covers cooked food stalls.
function centre(value: unknown): CentreRecord {
  const feature = object(value)
  const geometry = object(feature.geometry)
  const properties = object(feature.properties)
  const coordinates = geometry.coordinates

  if (geometry.type !== 'Point' || !Array.isArray(coordinates) || coordinates.length < 2) {
    throw new DataGovSgError('invalid_data')
  }

  const [longitude, latitude] = coordinates
  if (typeof longitude !== 'number' || !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
      typeof latitude !== 'number' || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isSafeInteger(properties.OBJECTID) || Number(properties.OBJECTID) <= 0) {
    throw new DataGovSgError('invalid_data')
  }

  const address = text(properties.ADDRESS_MYENV)
  const photo = text(properties.PHOTOURL)
  let photoUrl: string | null = null

  if (photo) {
    try {
      const parsed = new URL(photo)
      if (parsed.hostname === 'www.nea.gov.sg' && (parsed.protocol === 'https:' || parsed.protocol === 'http:')) {
        parsed.protocol = 'https:'
        photoUrl = parsed.toString()
      }
    } catch { /* An invalid photo URL does not invalidate the centre. */ }
  }

  return {
    id: `nea_${properties.OBJECTID}`,
    name: requiredText(properties.NAME),
    address,
    postalCode: postalCode(properties.ADDRESSPOSTALCODE) ?? postalCode(address),
    latitude,
    longitude,
    centreType: 'hawker centre',
    stallCount: typeof properties.NUMBER_OF_COOKED_FOOD_STALLS === 'number' &&
      Number.isSafeInteger(properties.NUMBER_OF_COOKED_FOOD_STALLS) && properties.NUMBER_OF_COOKED_FOOD_STALLS >= 0
      ? properties.NUMBER_OF_COOKED_FOOD_STALLS : null,
    status: text(properties.STATUS),
    photoUrl,
  }
}

/**
 * Fetch and validate the complete NEA Hawker Centres GeoJSON dataset.
 * The optional fetcher lets tests supply responses without network access.
 * Return centre records and source metadata. Throw DataGovSgError when unavailable, limited or invalid.
 * GeoJSON uses the poll endpoint without an initiate request.
 */
export async function fetchCentres(fetcher: Fetcher = fetch): Promise<Dataset<CentreRecord>> {
  const poll = object(await getJson(`https://api-open.data.gov.sg/v1/public/api/datasets/${CENTRES_ID}/poll-download`, fetcher))
  if (poll.code !== 0) 
    throw new DataGovSgError('invalid_data')
  
  const downloadUrl = requiredText(object(poll.data).url)
  try {
    if (new URL(downloadUrl).protocol !== 'https:') throw new DataGovSgError('invalid_data')
  } catch {
    throw new DataGovSgError('invalid_data')
  }

  const geojson = object(await getJson(downloadUrl, fetcher, false))
  if (geojson.type !== 'FeatureCollection' || !Array.isArray(geojson.features) || !geojson.features.length) {
    throw new DataGovSgError('invalid_data')
  }

  const records = geojson.features.map(centre)
  if (new Set(records.map((item) => item.id)).size !== records.length) 
    throw new DataGovSgError('invalid_data')

  return { records, source: await getSource(CENTRES_ID, fetcher) }
}

// Parse the publisher date format in UTC and reject impossible calendar dates.
function date(value: unknown): string | null {
  const raw = text(value)
  if (!raw || /^(na|nil|tbc)$/i.test(raw)) 
    return null

  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw)
  if (!match) 
    throw new DataGovSgError('invalid_data')

  const day = Number(match[1])
  const month = Number(match[2])
  const year = Number(match[3])
  const parsed = new Date(Date.UTC(year, month - 1, day))

  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
    throw new DataGovSgError('invalid_data')
  }

  return parsed.toISOString().slice(0, 10)
}

// Keep partial dates visible, but mark them unconfirmed for later status decisions.
function closure(value: unknown): ClosureRecord {
  const row = object(value)
  if (!Number.isSafeInteger(row._id) || Number(row._id) <= 0) 
    throw new DataGovSgError('invalid_data')

  const periods: ClosurePeriod[] = []
  let hasUnconfirmedDates = false

  for (const quarter of ['q1', 'q2', 'q3', 'q4'] as const) {
    const rawStart = row[`${quarter}_cleaningstartdate`]
    const rawEnd = row[`${quarter}_cleaningenddate`]
    if (/^tbc$/i.test(text(rawStart) ?? '') || /^tbc$/i.test(text(rawEnd) ?? '')) hasUnconfirmedDates = true
    const startDate = date(rawStart)
    const endDate = date(rawEnd)
    if (startDate !== null || endDate !== null) {
      if (startDate && endDate && endDate < startDate) throw new DataGovSgError('invalid_data')
      if (!startDate || !endDate) hasUnconfirmedDates = true
      periods.push({ id: `${CLOSURES_ID}_${row._id}_${quarter}`, startDate, endDate, reason: 'cleaning', remarks: note(row[`remarks_${quarter}`]) })
    }
  }

  const otherStart = date(row.other_works_startdate)
  const otherEnd = date(row.other_works_enddate)
  if (/^tbc$/i.test(text(row.other_works_startdate) ?? '') || /^tbc$/i.test(text(row.other_works_enddate) ?? '')) {
    hasUnconfirmedDates = true
  }

  if (otherStart !== null || otherEnd !== null) {
    if (otherStart && otherEnd && otherEnd < otherStart) 
      throw new DataGovSgError('invalid_data')

    if (!otherStart || !otherEnd) 
      hasUnconfirmedDates = true
    periods.push({ id: `${CLOSURES_ID}_${row._id}_works`, startDate: otherStart, endDate: otherEnd, reason: 'otherWorks', remarks: note(row.remarks_other_works) })
  }

  const address = requiredText(row.address_myenv)
  return {
    name: requiredText(row.name),
    address,
    postalCode: postalCode(address),
    periods,
    hasUnconfirmedDates,
  }
}

/**
 * Fetch every page of the NEA closure schedule and return source metadata.
 * The optional fetcher lets tests supply responses without network access.
 * Incomplete periods remain visible. A later status check must use only complete periods.
 * Throw DataGovSgError when the service is unavailable, rate limited or returns invalid data.
 */
export async function fetchClosures(fetcher: Fetcher = fetch): Promise<Dataset<ClosureRecord>> {
  const rows: unknown[] = []

  let total: number | null = null
  do {
    const url = `https://data.gov.sg/api/action/datastore_search?resource_id=${CLOSURES_ID}&limit=500&offset=${rows.length}`
    const payload = object(await getJson(url, fetcher))
    if (payload.success !== true) 
      throw new DataGovSgError('invalid_data')

    const result = object(payload.result)
    if (!Number.isSafeInteger(result.total) || Number(result.total) < 0 ||
        !Array.isArray(result.records) || !result.records.length && Number(result.total) > rows.length) {
      throw new DataGovSgError('invalid_data')
    }

    total = Number(result.total)
    rows.push(...result.records)
    if (rows.length > total || rows.length > 10000) 
      throw new DataGovSgError('invalid_data')
  } while (rows.length < total)

  return { records: rows.map(closure), source: await getSource(CLOSURES_ID, fetcher) }
}

/**
 * Match closure rows to centre IDs when each side has one unique postal code.
 * Return a map keyed by the stable centre ID. Unmatched centres have no map entry.
 * Callers must treat a missing entry as unknown closure information, not proof of opening.
 */
export function closuresByCentreId(centres: CentreRecord[], closures: ClosureRecord[]): Map<string, ClosureRecord> {
  const centreByPostal = new Map<string, CentreRecord | null>()

  for (const centre of centres) {
    if (!centre.postalCode) 
      continue

    centreByPostal.set(centre.postalCode, centreByPostal.has(centre.postalCode) ? null : centre)
  }

  const closureByPostal = new Map<string, ClosureRecord | null>()
  for (const closure of closures) {
    if (!closure.postalCode) 
      continue

    closureByPostal.set(closure.postalCode, closureByPostal.has(closure.postalCode) ? null : closure)
  }

  const linked = new Map<string, ClosureRecord>()
  for (const [postal, centre] of centreByPostal) {
    const closure = closureByPostal.get(postal)
    
    if (centre && closure) 
      linked.set(centre.id, closure)
  }

  return linked
}
