import type { Trail } from './trailSeed'
import { haversineMeters } from './withinRadius'

/**
 * Returns the fixed points for one catalogue stop, or zero for an unknown stop.
 * Difficulty sets the base. Each started kilometre from the previous ordered stop adds five points.
 * The first stop has no travel bonus. Device location never changes the award.
 */
export function trailStopPoints(trail: Pick<Trail, 'stops' | 'difficulty'>, stopId: string): number {
  const index = trail.stops.findIndex(stop => stop.stopId === stopId)
  if (index < 0) return 0
  const base = { Easy: 10, Moderate: 20, Hard: 30 }[trail.difficulty]
  const distance = index === 0 ? 0 : haversineMeters(trail.stops[index - 1].location, trail.stops[index].location)
  return base + 5 * Math.ceil(distance / 1000)
}

/** Returns the full trail point total before any stops have been rewarded. Badges are additional completion rewards. */
export function trailTotalPoints(trail: Pick<Trail, 'stops' | 'difficulty'>): number {
  return trail.stops.reduce((total, stop) => total + trailStopPoints(trail, stop.stopId), 0)
}
