// Pure Check-In distance helpers. No Firestore, Leaflet, or network access.
// The device location is used only for this decision and is never stored.

export type LatLng = { latitude: number, longitude: number }

const EARTH_RADIUS_METERS = 6371000

// Returns the great circle distance in metres between two points (haversine formula).
export function haversineMeters(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b.latitude - a.latitude)
  const dLng = toRad(b.longitude - a.longitude)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)))
}

// Returns true when the device is within the radius of the stop, inclusive.
// Inputs that are not finite numbers return false, so a bad location never completes a stop.
export function withinRadius(device: LatLng, stop: LatLng, radiusMeters: number): boolean {
  const values = [device.latitude, device.longitude, stop.latitude, stop.longitude, radiusMeters]
  if (!values.every(Number.isFinite) || radiusMeters < 0) return false
  return haversineMeters(device, stop) <= radiusMeters
}
