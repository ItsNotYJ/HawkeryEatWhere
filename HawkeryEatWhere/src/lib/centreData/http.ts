// The real Centre Data Access Module. It reads the Centre Data Endpoint over HTTPS,
// validates the payload, and reports one of the three failure kinds.
// No browser code in this application calls data.gov.sg directly.
import {
  CentreDataError,
  type CentreDataErrorKind,
  type CentreDataModule,
  type DiscoveryData,
} from './centreData'
import { parseCentreDataPayload } from './validate'

const ENDPOINT = '/api/centre-data'
const KINDS: CentreDataErrorKind[] = ['unavailable', 'rate_limited', 'invalid_data']

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isKind(value: unknown): value is CentreDataErrorKind {
  return typeof value === 'string' && KINDS.includes(value as CentreDataErrorKind)
}

// An aborted read is a superseded read, not a failure. The caller drops it silently.
function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  )
}

// Read the adapter error kind the endpoint reported.
// A missing or unreadable body falls back to the HTTP status, and any other status
// becomes unavailable, so every failure surfaces one known kind.
async function errorKindFor(response: Response): Promise<CentreDataErrorKind> {
  try {
    const body: unknown = await response.json()
    if (isObject(body) && isObject(body.error) && isKind(body.error.kind)) {
      return body.error.kind
    }
  } catch {
    // The body was absent or not JSON, which the status still classifies.
  }

  return response.status === 429 ? 'rate_limited' : 'unavailable'
}

export const httpCentreData: CentreDataModule = {
  // Read every centre and closure record in one request.
  // A network failure maps to unavailable, a malformed payload to invalid data, and an
  // abort is rethrown unchanged for the caller to ignore.
  async fetchDiscoveryData(signal?: AbortSignal): Promise<DiscoveryData> {
    let response: Response

    try {
      response = await fetch(ENDPOINT, {
        signal,
        headers: { accept: 'application/json' },
      })
    } catch (error) {
      if (isAbortError(error)) throw error
      throw new CentreDataError('unavailable')
    }

    if (!response.ok) throw new CentreDataError(await errorKindFor(response))

    let body: unknown
    try {
      body = await response.json()
    } catch {
      throw new CentreDataError('invalid_data')
    }

    const parsed = parseCentreDataPayload(body)
    if (!parsed) throw new CentreDataError('invalid_data')

    return parsed
  },

  // The real implementation of Home's centre lookup seam. Home's provider imports this
  // function in place of its stub at merge, with no change to Home's calling code.
  // An unknown id and unavailable data both resolve to null, so the caller can show a
  // could not open message rather than an empty detail view.
  async lookupCentre(centreId: string) {
    try {
      const data = await httpCentreData.fetchDiscoveryData()

      return data.centres.find((centre) => centre.id === centreId) ?? null
    } catch {
      return null
    }
  },
}
