// Runtime validation for the Centre Data Endpoint payload.
// The payload is JSON from over the network, so every field is checked before the
// screen sees it. A payload that fails these checks is rejected as invalid data rather
// than rendered with missing or invented values.
import type { CentreRecord, ClosurePeriod, ClosureRecord, DatasetSource } from './models'
import type { DiscoveryData } from './centreData'

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isText(value: unknown): value is string {
  return typeof value === 'string'
}

function isNullableText(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function isNullableCount(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
}

function isCoordinate(value: unknown, limit: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit
}

export function isCentre(value: unknown): value is CentreRecord {
  if (!isObject(value)) return false

  return (
    isText(value.id) &&
    value.id.length > 0 &&
    isText(value.name) &&
    isNullableText(value.address) &&
    isNullableText(value.postalCode) &&
    isCoordinate(value.latitude, 90) &&
    isCoordinate(value.longitude, 180) &&
    ['hawker centre', 'supermarket', 'hawker or heartland merchant'].includes(String(value.centreType)) &&
    isNullableCount(value.stallCount) &&
    isNullableText(value.status) &&
    isNullableText(value.photoUrl)
  )
}

function isPeriod(value: unknown): value is ClosurePeriod {
  if (!isObject(value)) return false

  return (
    isText(value.id) &&
    isNullableText(value.startDate) &&
    isNullableText(value.endDate) &&
    (value.reason === 'cleaning' || value.reason === 'otherWorks') &&
    isNullableText(value.remarks)
  )
}

function isClosure(value: unknown): value is ClosureRecord {
  if (!isObject(value)) return false

  return (
    isText(value.name) &&
    isText(value.address) &&
    isNullableText(value.postalCode) &&
    Array.isArray(value.periods) &&
    value.periods.every(isPeriod) &&
    typeof value.hasUnconfirmedDates === 'boolean'
  )
}

export function isSource(value: unknown): value is DatasetSource {
  if (!isObject(value)) return false

  return (
    isText(value.datasetId) &&
    isText(value.url) &&
    isText(value.lastUpdatedAt) &&
    isText(value.fetchedAt)
  )
}

// Parse one endpoint payload into discovery data, or null when any part is malformed.
// An unreadable closure entry is rejected rather than dropped, so a broken payload never
// turns into a centre that looks open.
export function parseCentreDataPayload(body: unknown): DiscoveryData | null {
  if (!isObject(body)) return null

  const { centres, closuresByCentreId, centresSource, closuresSource } = body

  if (!Array.isArray(centres) || !centres.every(isCentre)) return null
  if (!Array.isArray(closuresByCentreId)) return null
  if (!isSource(centresSource) || !isSource(closuresSource)) return null

  const closureMap = new Map<string, ClosureRecord>()
  for (const entry of closuresByCentreId) {
    if (!Array.isArray(entry) || entry.length !== 2) return null
    const [centreId, closure] = entry
    if (!isText(centreId) || !isClosure(closure)) return null
    closureMap.set(centreId, closure)
  }

  return {
    centres,
    closuresByCentreId: closureMap,
    centresSource,
    closuresSource,
  }
}
