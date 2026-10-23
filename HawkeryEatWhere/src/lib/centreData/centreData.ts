// The one interface both Search and Home use to read Centre and Closure records.
// The browser never calls data.gov.sg. Every read goes through this module and the
// Centre Data Endpoint, which keeps the dataset key on the server.
import type { CentreRecord, ClosureRecord, DatasetSource } from './models'

export type CentreDataErrorKind = 'unavailable' | 'rate_limited' | 'invalid_data'

// A failed read always carries one of the three kinds, so the screen can show a
// specific message and a retry instead of an unmapped failure.
export class CentreDataError extends Error {
  readonly kind: CentreDataErrorKind

  constructor(kind: CentreDataErrorKind) {
    super(`centre data ${kind.replace('_', ' ')}`)
    this.kind = kind
  }
}

// One discovery pass: every centre, the closure record matched to each centre by
// postal code, and the publisher metadata for both datasets.
// A centre with no entry in the map has unknown closure information, not an open centre.
export type DiscoveryData = {
  centres: CentreRecord[]
  closuresByCentreId: Map<string, ClosureRecord>
  centresSource: DatasetSource
  closuresSource: DatasetSource
}

export interface CentreDataModule {
  // Read every centre and its closure record. Rejects with CentreDataError on failure,
  // and rejects with the browser abort error when the caller aborts a superseded read.
  fetchDiscoveryData(signal?: AbortSignal): Promise<DiscoveryData>

  // Resolve one stable centre id to its record, or null when the centre is missing or
  // the data is unavailable. This is the real implementation of Home's centre lookup seam.
  lookupCentre(centreId: string): Promise<CentreRecord | null>
}
