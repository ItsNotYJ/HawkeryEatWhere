// Restrict the discovered centres by the criteria the screen offers.
// Distance is handled by the Search Radius, so it is not repeated as a filter here.
import type { CentreRecord } from '../../../lib/centreData/models'
import type { Availability } from './availability'

// The dataset does not populate a healthier options field today.
// Unknown means the data source says nothing, which is not the same as a no.
export type HealthierOptions = 'yes' | 'no' | 'unknown'

export type CentreFilters = {
  availability?: Availability
  healthierOptions?: (centre: CentreRecord) => HealthierOptions
}

// Keep the centres that satisfy every applied filter.
// Returns a subset of the input and never invents an availability or a healthier value.
export function applyFilters(
  centres: CentreRecord[],
  filters: CentreFilters,
  availabilityOf: (centre: CentreRecord) => Availability,
): CentreRecord[] {
  return centres.filter((centre) => {
    if (filters.availability && availabilityOf(centre) !== filters.availability) return false

    if (filters.healthierOptions) {
      // An unknown value is kept out of a yes result and is never reported as a no.
      if (filters.healthierOptions(centre) !== 'yes') return false
    }

    return true
  })
}
