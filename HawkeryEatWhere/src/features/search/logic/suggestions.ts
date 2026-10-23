// Suggestions for the search box. They come from the centres already loaded for the
// screen, so typing never triggers another request and suggestions work before a search
// location is set.
import type { CentreRecord } from '../../../lib/centreData/models'
import { distanceMeters, type Coordinates } from './distance'
import { matchesSearch } from './search'

// Below this length a prefix matches too much to be useful.
export const MIN_SUGGESTION_LENGTH = 2

// Up to limit centres that match the typed term.
// With a search location they are ordered nearest first, otherwise by name.
export function suggestCentres(
  centres: CentreRecord[],
  term: string,
  origin: Coordinates | null,
  limit = 6,
): CentreRecord[] {
  if (term.trim().length < MIN_SUGGESTION_LENGTH) return []

  const matches = centres.filter((centre) => matchesSearch(centre, term))

  matches.sort((a, b) =>
    origin
      ? distanceMeters(origin, a) - distanceMeters(origin, b)
      : a.name.localeCompare(b.name),
  )

  return matches.slice(0, limit)
}
