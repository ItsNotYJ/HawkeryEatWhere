import type { Trail } from './trailSeed'
import { haversineMeters, type LatLng } from './withinRadius'

export type TrailFilters = {
  theme?: string,
  area?: string,
  distanceBand?: string,
  difficulty?: string,
}

// Pure conjunctive filter. A trail is kept only when it matches every filter that is set.
// Unset or empty filters are ignored, so an empty filter set returns every trail.
export function filterTrails(trails: Trail[], filters: TrailFilters): Trail[] {
  const applied = (Object.keys(filters) as (keyof TrailFilters)[])
    .filter((key) => filters[key] !== undefined && filters[key] !== '')
  return trails.filter((trail) => applied.every((key) => trail[key] === filters[key]))
}

/**
 * Returns a new list ordered by great circle distance to each first stop.
 * Expired trails always come last. Within each group, a missing or invalid origin preserves catalogue order.
 * Equal distances preserve input order.
 */
export function sortTrailsByLocation(trails: Trail[], origin: LatLng | null, now = Date.now()): Trail[] {
  const validOrigin = origin && Number.isFinite(origin.latitude) && Number.isFinite(origin.longitude) && Math.abs(origin.latitude) <= 90 && Math.abs(origin.longitude) <= 180
  return [...trails].sort((a, b) => {
    const expiryOrder = Number(now > a.validityEndMs) - Number(now > b.validityEndMs)
    if (expiryOrder !== 0) return expiryOrder
    return validOrigin ? haversineMeters(origin, a.stops[0].location) - haversineMeters(origin, b.stops[0].location) : 0
  })
}
