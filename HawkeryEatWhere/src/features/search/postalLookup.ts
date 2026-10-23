import type { Coordinates } from './logic/distance'

// Resolve a Singapore postal code with the map provider already used by Search.
// The caller supplies an abort signal. Unmatched codes return null, service failures reject.
export async function lookupPostalCode(postalCode: string, signal: AbortSignal): Promise<Coordinates | null> {
  if (!/^\d{6}$/.test(postalCode)) return null
  const key = import.meta.env.VITE_MAPTILER_KEY
  if (!key) throw new Error('MapTiler key is missing')

  const url = new URL(`https://api.maptiler.com/geocoding/${postalCode}%20Singapore.json`)
  url.searchParams.set('key', key)
  url.searchParams.set('country', 'sg')
  url.searchParams.set('types', 'postal_code')
  url.searchParams.set('limit', '3')

    const response = await fetch(url, { signal })
    if (!response.ok) throw new Error(`Postal lookup returned ${response.status}`)
    const payload: unknown = await response.json()
    if (!payload || typeof payload !== 'object' || !('features' in payload) || !Array.isArray(payload.features)) return null

    for (const feature of payload.features) {
      if (!feature || typeof feature !== 'object') continue
      const item = feature as { place_name?: unknown; center?: unknown; properties?: { postal?: unknown } }
      const exact = item.properties?.postal === postalCode ||
        (typeof item.place_name === 'string' && new RegExp(`\\b${postalCode}\\b`).test(item.place_name))
      if (!exact || !Array.isArray(item.center) || item.center.length < 2) continue
      const [longitude, latitude] = item.center
      if (typeof latitude === 'number' && typeof longitude === 'number' &&
        latitude >= 1.15 && latitude <= 1.5 && longitude >= 103.6 && longitude <= 104.1) {
        return { latitude, longitude }
      }
    }
    return null
}
