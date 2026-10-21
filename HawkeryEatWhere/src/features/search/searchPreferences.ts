// Search settings that must outlive a single render of the screen.
// The chosen radius lasts for the signed in session, so switching tabs does not throw away
// a radius the user already widened. A page reload starts a new session at the default.
export const DEFAULT_RADIUS_METERS = 8000
export const RADIUS_STEP_METERS = 2000
export const MAX_RADIUS_METERS = 40000

let radiusMeters = DEFAULT_RADIUS_METERS

// The radius the screen should start with.
export function currentRadiusMeters(): number {
  return radiusMeters
}

// Record a radius the user chose, so a later mount starts from it.
export function rememberRadiusMeters(value: number): void {
  radiusMeters = value
}

// Restore the default. Sign out and tests use this.
export function resetSearchPreferences(): void {
  radiusMeters = DEFAULT_RADIUS_METERS
}
