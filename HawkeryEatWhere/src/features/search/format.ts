// Shared text formatting for distances and availability labels.
// Labels carry a word, so status is never communicated by colour alone.
import type { Availability } from './logic/availability'

// Show metres below one kilometre and one decimal place above it.
export function formatDistance(meters: number): string {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`
}

// The word for each availability state. The matching icon lives in AvailabilityLabel.
export const AVAILABILITY_LABELS: Record<Availability, string> = {
  open: 'Open',
  closingSoon: 'Closing soon',
  closed: 'Closed',
  unavailable: 'Closure data unavailable',
}
