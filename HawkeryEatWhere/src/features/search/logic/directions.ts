// Build the handoff to the external map service.
// The team confirms which service is configured. The default opens Google Maps
// directions for the destination, and VITE_EXTERNAL_MAP_URL replaces that prefix.
import type { CentreRecord } from '../../../lib/centreData/models'

const DEFAULT_MAP_URL = 'https://www.google.com/maps/dir/?api=1&destination='

// Return the destination URL, or null when the centre has no usable coordinates.
// The screen reports directions unavailable instead of opening an empty map.
export function directionsUrl(centre: CentreRecord): string | null {
  if (!Number.isFinite(centre.latitude) || !Number.isFinite(centre.longitude)) return null

  const base = import.meta.env.VITE_EXTERNAL_MAP_URL || DEFAULT_MAP_URL

  return `${base}${centre.latitude},${centre.longitude}`
}
