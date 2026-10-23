// Alternatives offered when the user requests directions to a centre that is closed on
// the selected date. Ordered by distance from the closed centre, nearest first.
import type { CentreRecord } from '../../../lib/centreData/models'
import type { Availability } from './availability'
import { distanceMeters } from './distance'

// Keep centres that are not recorded as closed, excluding the closed centre itself.
// A centre whose availability is unavailable is kept, because it is not recorded closed.
export function openAlternatives(
  closedCentre: CentreRecord,
  centres: CentreRecord[],
  availabilityOf: (centre: CentreRecord) => Availability,
): CentreRecord[] {
  return centres
    .filter((centre) => centre.id !== closedCentre.id)
    .filter((centre) => availabilityOf(centre) !== 'closed')
    .sort((a, b) => distanceMeters(closedCentre, a) - distanceMeters(closedCentre, b))
}
