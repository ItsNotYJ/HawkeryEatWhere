// Resolve a manually entered search location to a point.
// The application has no geocoder, so entries are matched against the fetched centre
// coordinates. A six digit postal code must match a centre exactly. An area name matches
// centre names and addresses, and several matches resolve to their centre point.
import type { CentreRecord } from '../../lib/centreData/models'
import type { Coordinates } from './logic/distance'

export type ManualLocationResult =
  | { ok: true; location: Coordinates; matches: number }
  | { ok: false; reason: 'invalid_postal' | 'not_found' }

// ponytail: manual entries resolve against centre coordinates instead of a geocoder.
// Ceiling, a postal code or area with no centre nearby cannot be resolved, and accuracy is
// centre granularity rather than street granularity. Upgrade path, add a postal to
// coordinate lookup behind this same function without changing the location flow.
export function resolveManualLocation(
  entry: string,
  centres: CentreRecord[],
): ManualLocationResult {
  const term = entry.trim()
  if (!term) return { ok: false, reason: 'not_found' }

  if (/^\d+$/.test(term)) {
    if (!/^\d{6}$/.test(term)) return { ok: false, reason: 'invalid_postal' }

    const match = centres.find((centre) => centre.postalCode === term)

    return match
      ? {
          ok: true,
          location: { latitude: match.latitude, longitude: match.longitude },
          matches: 1,
        }
      : { ok: false, reason: 'not_found' }
  }

  const needle = term.toLowerCase()
  const matches = centres.filter(
    (centre) =>
      centre.name.toLowerCase().includes(needle) ||
      (centre.address ?? '').toLowerCase().includes(needle),
  )

  if (matches.length === 0) return { ok: false, reason: 'not_found' }
  if (matches.length === 1) {
    return {
      ok: true,
      location: { latitude: matches[0].latitude, longitude: matches[0].longitude },
      matches: 1,
    }
  }

  const latitude = matches.reduce((sum, centre) => sum + centre.latitude, 0) / matches.length
  const longitude = matches.reduce((sum, centre) => sum + centre.longitude, 0) / matches.length

  return { ok: true, location: { latitude, longitude }, matches: matches.length }
}
