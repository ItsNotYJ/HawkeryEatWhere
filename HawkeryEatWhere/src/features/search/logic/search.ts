// Search text matching for the centre list and map.
// The adapter model has no separate area field, so the address stands in for the area.
import type { CentreRecord } from '../../../lib/centreData/models'

// Match when the trimmed term appears in the name, the postal code, or the address.
// An empty term matches every centre so clearing the box restores the full list.
export function matchesSearch(centre: CentreRecord, term: string): boolean {
  const needle = term.trim().toLowerCase()
  if (!needle) return true

  return [centre.name, centre.postalCode ?? '', centre.address ?? ''].some((value) =>
    value.toLowerCase().includes(needle),
  )
}
