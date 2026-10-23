// Hand navigation to the external map service.
// The application gives no in app turn by turn guidance.
import type { CentreRecord } from '../../lib/centreData/models'
import { directionsUrl } from './logic/directions'

export type DirectionsOutcome = 'opened' | 'unavailable'

// Open the configured map service for the centre.
// Returns unavailable when the record has no coordinates.
// The browser may return null for a successful window opened with noopener.
export function openDirections(centre: CentreRecord): DirectionsOutcome {
  const url = directionsUrl(centre)
  if (!url) return 'unavailable'

  window.open(url, '_blank', 'noopener,noreferrer')

  return 'opened'
}
