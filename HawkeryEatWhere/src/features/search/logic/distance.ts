// Straight line distance and radius membership.
// Pure functions so the rules are testable without a map or the network.
import type { CentreRecord } from '../../../lib/centreData/models'

export type Coordinates = { latitude: number; longitude: number }

const EARTH_RADIUS_METERS = 6371008.8

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180
}

// Great circle distance in metres between two points.
// A centre record carries latitude and longitude, so it can be passed directly.
export function distanceMeters(a: Coordinates, b: Coordinates): number {
  const latitudeDelta = toRadians(b.latitude - a.latitude)
  const longitudeDelta = toRadians(b.longitude - a.longitude)
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) * Math.cos(toRadians(b.latitude)) * Math.sin(longitudeDelta / 2) ** 2

  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(haversine)))
}

// Keep exactly the centres whose distance from the origin is within the radius.
// A centre on the radius counts as within it.
export function withinRadius(
  centres: CentreRecord[],
  origin: Coordinates,
  radiusMeters: number,
): CentreRecord[] {
  return centres.filter((centre) => distanceMeters(origin, centre) <= radiusMeters)
}
