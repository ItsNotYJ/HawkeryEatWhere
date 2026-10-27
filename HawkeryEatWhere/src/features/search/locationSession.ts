// Device location for the search origin.
// Geolocation is requested at most once per signed in session, and the last known point
// is kept in module scope. Switching tabs therefore does not ask for permission again.
// Coordinates stay in memory. They are never written to storage or Firestore.
import type { Coordinates } from './logic/distance'

let requested = false
let cached: Coordinates | null = null

// The last granted device location, or null when none is known.
export function cachedDeviceLocation(): Coordinates | null {
  return cached
}

// True once the session has asked for permission, whether or not it was granted.
export function hasRequestedDeviceLocation(): boolean {
  return requested
}

// Clear the session state. Sign out and tests use this.
export function resetDeviceLocationSession(): void {
  requested = false
  cached = null
}

// Ask the browser for the current position and stop waiting after the timeout.
// Browsers do not honour their own timeout reliably, so this timer decides the bound.
// Returns null when permission is denied, geolocation is unavailable, or it times out.
export function requestDeviceLocation(timeoutMs = 10000): Promise<Coordinates | null> {
  requested = true

  const geolocation = typeof navigator === 'undefined' ? undefined : navigator.geolocation
  if (!geolocation) return Promise.resolve(null)

  return new Promise((resolve) => {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const finish = (location: Coordinates | null) => {
      if (settled) return
      settled = true
      if (timer !== undefined) clearTimeout(timer)
      resolve(location)
    }

    timer = setTimeout(() => finish(null), timeoutMs)

    geolocation.getCurrentPosition(
      (position) => {
        cached = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        }
        finish(cached)
      },
      () => finish(null),
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 60000 },
    )
  })
}
