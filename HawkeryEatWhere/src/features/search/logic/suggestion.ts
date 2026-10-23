// One suggested centre at a time, near the search location and not closed on the
// selected date. Already shown centres are tracked by the screen so another request
// returns a different centre.
import type { CentreRecord } from '../../../lib/centreData/models'
import type { Availability } from './availability'
import { distanceMeters, withinRadius, type Coordinates } from './distance'

// Return the nearest eligible centre, or null when none remains.
// Closed centres are excluded. A centre whose data is unavailable is kept because it is
// not recorded as closed.
export function nextSuggestion(
  centres: CentreRecord[],
  origin: Coordinates,
  radiusMeters: number,
  availabilityOf: (centre: CentreRecord) => Availability,
  alreadyShown: ReadonlySet<string>,
): CentreRecord | null {
  const candidates = withinRadius(centres, origin, radiusMeters)
    .filter((centre) => availabilityOf(centre) !== 'closed')
    .filter((centre) => !alreadyShown.has(centre.id))
    .sort((a, b) => distanceMeters(origin, a) - distanceMeters(origin, b))

  return candidates[0] ?? null
}
