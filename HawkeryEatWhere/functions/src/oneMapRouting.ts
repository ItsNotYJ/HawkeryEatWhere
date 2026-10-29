import { isRouteLocation, type DirectionsRoute, type RouteRequest } from '../../src/lib/routing'

export class RoutingError extends Error {
  constructor(public readonly kind: 'unavailable' | 'no_route' | 'rate_limited' | 'invalid_data') { super(kind) }
}

// Decode OneMap geometry with bounded input and continuation lengths.
export function decodeRouteGeometry(encoded: unknown): [number, number][] {
  if (typeof encoded !== 'string' || !encoded.length || encoded.length > 400000) throw new RoutingError('invalid_data')
  const geometry = encoded
  let index = 0
  let latitude = 0
  let longitude = 0
  const points: [number, number][] = []
  function delta(): number {
    let result = 0
    for (let shift = 0; shift <= 25; shift += 5) {
      if (index >= geometry.length) throw new RoutingError('invalid_data')
      const value = geometry.charCodeAt(index++) - 63
      if (value < 0 || value > 63) throw new RoutingError('invalid_data')
      result |= (value & 31) << shift
      if (value < 32) return result & 1 ? ~(result >>> 1) : result >>> 1
    }
    throw new RoutingError('invalid_data')
  }
  while (index < geometry.length) {
    latitude += delta()
    longitude += delta()
    const point = { latitude: latitude / 1e5, longitude: longitude / 1e5 }
    if (!isRouteLocation(point)) throw new RoutingError('invalid_data')
    points.push([point.latitude, point.longitude])
  }
  if (points.length < 2) throw new RoutingError('invalid_data')
  return points
}

// Normalize the documented walking, cycling and driving response, never upstream HTML or error text.
// Invalid payloads and missing routes throw a typed RoutingError.
export function parseOneMapRoute(payload: unknown): DirectionsRoute {
  if (!payload || typeof payload !== 'object') throw new RoutingError('invalid_data')
  const data = payload as Record<string, unknown>
  if (typeof data.status !== 'number') throw new RoutingError('invalid_data')
  if (data.status !== 0) throw new RoutingError('no_route')
  const summary = data.route_summary as Record<string, unknown> | undefined
  const bounded = (value: unknown, max: number): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max
  if (!summary || !bounded(summary.total_distance, 500000) || !bounded(summary.total_time, 604800) ||
    !Array.isArray(data.route_instructions) || !data.route_instructions.length || data.route_instructions.length > 5000) throw new RoutingError('invalid_data')
  const steps = data.route_instructions.map((row: unknown) => {
    if (!Array.isArray(row) || typeof row[9] !== 'string' || !row[9].trim() || row[9].length > 1000 ||
      !bounded(row[2], 500000) || typeof row[3] !== 'string') throw new RoutingError('invalid_data')
    const coordinates = row[3].split(',').map(Number)
    const location = { latitude: coordinates[0], longitude: coordinates[1] }
    if (coordinates.length !== 2 || !isRouteLocation(location)) throw new RoutingError('invalid_data')
    return { instruction: row[9].trim(), distance: row[2], location }
  })
  return { points: decodeRouteGeometry(data.route_geometry), distance: summary.total_distance, duration: summary.total_time, steps }
}

/**
 * Reads the first itinerary from a OneMap public transport response and returns normalized geometry and leg instructions.
 * Missing journeys reject with no_route. Malformed coordinates, metrics or geometry reject with invalid_data.
 */
export function parseOneMapTransitRoute(payload: unknown): DirectionsRoute {
  if (!payload || typeof payload !== 'object') throw new RoutingError('invalid_data')
  const data = payload as { error?: unknown; plan?: { itineraries?: unknown } }
  if (data.error) throw new RoutingError('no_route')
  const itineraries = data.plan?.itineraries
  if (!Array.isArray(itineraries)) throw new RoutingError('invalid_data')
  if (!itineraries.length) throw new RoutingError('no_route')
  const itinerary = itineraries[0]
  const bounded = (value: unknown, max: number): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max
  if (!itinerary || !bounded(itinerary.duration, 604800) || !Array.isArray(itinerary.legs) || !itinerary.legs.length || itinerary.legs.length > 100) throw new RoutingError('invalid_data')
  const points: [number, number][] = []
  const steps: DirectionsRoute['steps'] = []
  let distance = 0
  for (const leg of itinerary.legs) {
    if (!leg || !bounded(leg.distance, 500000) || typeof leg.mode !== 'string' || leg.mode.length > 40) throw new RoutingError('invalid_data')
    const location = { latitude: leg.from?.lat, longitude: leg.from?.lon }
    if (!isRouteLocation(location) || typeof leg.to?.name !== 'string' || !leg.to.name.trim() || leg.to.name.length > 200) throw new RoutingError('invalid_data')
    const geometry = decodeRouteGeometry(leg.legGeometry?.points)
    if (points.length + geometry.length > 100000) throw new RoutingError('invalid_data')
    for (const point of geometry) points.push(point)
    distance += leg.distance
    const service = typeof leg.route === 'string' && leg.route.length <= 40 ? ` ${leg.route}`.trimEnd() : ''
    const mode = leg.mode === 'WALK' ? 'Walk' : leg.mode === 'BUS' ? 'Bus' : leg.mode === 'SUBWAY' || leg.mode === 'RAIL' ? 'Train' : 'Public transport'
    steps.push({ instruction: `${mode}${service} to ${leg.to.name}`, distance: leg.distance, location })
  }
  if (distance > 500000) throw new RoutingError('invalid_data')
  return { points, distance, duration: itinerary.duration, steps }
}

// Cache only the access token, not users, locations or routes. Refresh before actual expiry.
// Read credentials only for authentication, return normalized directions or a safe RoutingError.
export function createOneMapRouter(credentials: () => { email: string; password: string }, fetcher: typeof fetch = fetch) {
  let token: { value: string; expires: number } | null = null
  let pending: Promise<string> | null = null
  async function accessToken(): Promise<string> {
    if (token && token.expires > Date.now() + 60000) return token.value
    if (pending) return pending
    pending = (async () => {
      const response = await fetcher('https://www.onemap.gov.sg/api/auth/post/getToken', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials()), signal: AbortSignal.timeout(10000),
      })
      if (response.status === 429) throw new RoutingError('rate_limited')
      if (!response.ok) throw new RoutingError('unavailable')
      const data = await response.json() as { access_token?: unknown; expiry_timestamp?: unknown }
      const expires = Number(data.expiry_timestamp) * 1000
      if (typeof data.access_token !== 'string' || !data.access_token || !Number.isFinite(expires) || expires <= Date.now() + 60000) throw new RoutingError('unavailable')
      token = { value: data.access_token, expires }
      return token.value
    })()
    try { return await pending } finally { pending = null }
  }
  return async (input: RouteRequest): Promise<DirectionsRoute> => {
    try {
      const url = new URL('https://www.onemap.gov.sg/api/public/routingsvc/route')
      url.searchParams.set('start', `${input.start.latitude},${input.start.longitude}`)
      url.searchParams.set('end', `${input.end.latitude},${input.end.longitude}`)
      url.searchParams.set('routeType', input.mode)
      if (input.mode === 'pt') {
        // OneMap expects Singapore departure time, regardless of the server timezone.
        const singapore = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString()
        url.searchParams.set('date', `${singapore.slice(5, 7)}-${singapore.slice(8, 10)}-${singapore.slice(0, 4)}`)
        url.searchParams.set('time', singapore.slice(11, 19))
        url.searchParams.set('mode', 'TRANSIT')
        url.searchParams.set('numItineraries', '1')
      }
      for (let attempt = 0; attempt < 2; attempt++) {
        const usedToken = await accessToken()
        const response = await fetcher(url, { headers: { Authorization: usedToken }, signal: AbortSignal.timeout(10000) })
        if (response.status === 401 && attempt === 0) {
          if (token?.value === usedToken) token = null
          continue
        }
        if (response.status === 429) throw new RoutingError('rate_limited')
        if (!response.ok) throw new RoutingError('unavailable')
        const payload: unknown = await response.json()
        return input.mode === 'pt' ? parseOneMapTransitRoute(payload) : parseOneMapRoute(payload)
      }
      throw new RoutingError('unavailable')
    } catch (error) {
      if (error instanceof RoutingError) throw error
      throw new RoutingError('unavailable')
    }
  }
}
