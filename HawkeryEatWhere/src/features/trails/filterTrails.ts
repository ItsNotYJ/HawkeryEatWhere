import type { Trail } from './trailSeed'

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
