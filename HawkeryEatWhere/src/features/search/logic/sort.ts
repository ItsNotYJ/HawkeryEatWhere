// Order the discovered centres by distance, name, or number of stalls.
// The input array is never mutated, so the same computed set can feed the map and the
// list while each caller sorts its own copy.
import type { CentreRecord } from '../../../lib/centreData/models'
import { distanceMeters, type Coordinates } from './distance'

export type SortOrder = 'distance' | 'name' | 'stalls'

// A centre with no published stall count sorts after every centre that has one.
function compareStalls(a: CentreRecord, b: CentreRecord): number {
  if (a.stallCount === null && b.stallCount === null) return 0
  if (a.stallCount === null) return 1
  if (b.stallCount === null) return -1
  return a.stallCount - b.stallCount
}

// Return a new array ordered by the chosen key.
// Distance order needs an origin, so it falls back to name order when none is known.
export function sortCentres(
  centres: CentreRecord[],
  order: SortOrder,
  origin: Coordinates | null,
): CentreRecord[] {
  const copy = [...centres]

  if (order === 'stalls') return copy.sort(compareStalls)

  if (order === 'name' || !origin) {
    return copy.sort((a, b) => a.name.localeCompare(b.name))
  }

  // Calculate each distance once instead of repeating trigonometry for every sort comparison.
  return copy.map((centre) => ({ centre, distance: distanceMeters(origin, centre) }))
    .sort((a, b) => a.distance - b.distance)
    .map(({ centre }) => centre)
}
