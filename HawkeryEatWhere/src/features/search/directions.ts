// Hand navigation to the external map service.
// The application gives no in app turn by turn guidance. A blocked popup counts as a
// failed launch so the screen can show the centre address instead.
import type { CentreRecord } from '../../lib/centreData/models'
import { directionsUrl } from './logic/directions'

export type DirectionsOutcome = 'opened' | 'unavailable' | 'blocked'

// Open the configured map service for the centre.
// Returns unavailable when the record has no coordinates and blocked when the browser
// refused the new window.
export function openDirections(centre: CentreRecord): DirectionsOutcome {
  const url = directionsUrl(centre)
  if (!url) return 'unavailable'

  const opened = window.open(url, '_blank', 'noopener,noreferrer')

  return opened ? 'opened' : 'blocked'
}
