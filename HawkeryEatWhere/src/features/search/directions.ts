import { getFunctions, httpsCallable } from 'firebase/functions'
import { auth, firebaseApp } from '../../lib/firebase'
import { isRouteRequest, type DirectionsRoute, type RouteRequest } from '../../lib/routing'

const routes = new Map<string, { expires: number; result: Promise<DirectionsRoute> }>()

// Clear route geometry on sign out. Coordinates are kept only in session memory.
export function clearDirectionsCache(): void { routes.clear() }

// Request an authenticated OneMap route or reuse a recent identical journey for this user.
// Walking and cycling last one day, driving fifteen minutes and public transport one minute.
// Failed requests are removed for retry. Errors never expose server credentials.
export async function getDirections(request: RouteRequest): Promise<DirectionsRoute> {
  if (!isRouteRequest(request)) throw new Error('Choose valid starting and destination locations in Singapore.')
  if (!firebaseApp || !auth?.currentUser) throw new Error('Sign in to get directions.')
  const key = JSON.stringify([auth.currentUser.uid, request.mode, request.start.latitude, request.start.longitude, request.end.latitude, request.end.longitude])
  const cached = routes.get(key)
  if (cached && cached.expires > Date.now()) return cached.result
  const ttl = request.mode === 'pt' ? 60000 : request.mode === 'drive' ? 900000 : 86400000
  const result = fetchDirections(request)
  for (const [id, entry] of routes) if (entry.expires <= Date.now()) routes.delete(id)
  if (routes.size >= 100) routes.delete(routes.keys().next().value!)
  routes.set(key, { expires: Date.now() + ttl, result })
  void result.catch(() => { if (routes.get(key)?.result === result) routes.delete(key) })
  return result
}

async function fetchDirections(request: RouteRequest): Promise<DirectionsRoute> {
  try {
    return (await httpsCallable<RouteRequest, DirectionsRoute>(getFunctions(firebaseApp!), 'getOneMapRoute', { timeout: 45000 })(request)).data
  } catch (error) {
    const code = (error as { code?: string }).code
    if (code === 'functions/not-found') throw new Error('No route is available for this journey. Try another travel mode or try again later.')
    if (code === 'functions/unauthenticated') throw new Error('Your session expired. Sign in again to get directions.')
    if (code === 'functions/resource-exhausted') throw new Error('OneMap is busy. Please wait a moment before trying again.')
    throw new Error('OneMap directions are unavailable. Please try again shortly.')
  }
}
