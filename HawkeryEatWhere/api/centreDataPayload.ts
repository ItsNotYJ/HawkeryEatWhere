// Builds the Centre Data Endpoint response.
// This module holds no runtime globals, so tests call it directly with a stubbed fetcher
// and the Vercel handler only has to move the result onto the HTTP response.
import {
  DataGovSgError,
  closuresByCentreId,
  fetchCentres,
  fetchClosures,
  type ClosureRecord,
  type DatasetSource,
} from '../server/dataGovSg.ts'

import type { CentreRecord } from '../src/lib/centreData/models.ts'

// One combined payload so a discovery pass costs a single request.
// The closure map is sent as entries because a Map does not survive JSON.
export type CentreDataPayload = {
  centres: CentreRecord[]
  closuresByCentreId: [string, ClosureRecord][]
  centresSource: DatasetSource
  closuresSource: DatasetSource
}

export type CentreDataErrorKind = 'unavailable' | 'rate_limited' | 'invalid_data'

export type CentreDataErrorBody = { error: { kind: CentreDataErrorKind } }

export type CentreDataResponse = {
  status: number
  body: CentreDataPayload | CentreDataErrorBody
}

// Map each adapter failure to a status the client can act on.
// Any other throw becomes unavailable so the client never receives an unknown kind.
const STATUS_BY_KIND: Record<CentreDataErrorKind, number> = {
  rate_limited: 429,
  unavailable: 503,
  invalid_data: 502,
}

export async function buildCentreDataResponse(
  fetcher: typeof fetch = fetch,
): Promise<CentreDataResponse> {
  try {
    const [centres, closures] = await Promise.all([
      fetchCentres(fetcher),
      fetchClosures(fetcher),
    ])

    return {
      status: 200,
      body: {
        centres: centres.records,
        closuresByCentreId: [...closuresByCentreId(centres.records, closures.records)],
        centresSource: centres.source,
        closuresSource: closures.source,
      },
    }
  } catch (error) {
    const kind: CentreDataErrorKind =
      error instanceof DataGovSgError ? error.kind : 'unavailable'

    return { status: STATUS_BY_KIND[kind], body: { error: { kind } } }
  }
}
