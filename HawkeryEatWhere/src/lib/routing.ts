import type { Coordinates } from '../features/search/logic/distance'

export type RouteMode = 'walk' | 'cycle' | 'drive' | 'pt'
export type RouteRequest = { start: Coordinates; end: Coordinates; mode: RouteMode }
export type RouteStep = { instruction: string; distance: number; location: Coordinates }
export type DirectionsRoute = { points: [number, number][]; distance: number; duration: number; steps: RouteStep[] }

// Keep route requests within Singapore and reject nonnumeric or missing coordinates.
export function isRouteLocation(value: unknown): value is Coordinates {
  if (!value || typeof value !== 'object') return false
  const point = value as Coordinates
  return Number.isFinite(point.latitude) && Number.isFinite(point.longitude) &&
    point.latitude >= 1.15 && point.latitude <= 1.5 && point.longitude >= 103.6 && point.longitude <= 104.1
}

// Validate callable input before spending OneMap quota.
export function isRouteRequest(value: unknown): value is RouteRequest {
  if (!value || typeof value !== 'object') return false
  const request = value as RouteRequest
  return isRouteLocation(request.start) && isRouteLocation(request.end) && ['walk', 'cycle', 'drive', 'pt'].includes(request.mode)
}
