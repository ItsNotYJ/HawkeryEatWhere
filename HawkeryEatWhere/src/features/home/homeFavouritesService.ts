import type { User } from 'firebase/auth'
import { listFavourites } from '../favourites/favouriteService'
import { getCentreData } from '../../lib/centreData/provider'
import { loadGoWhere } from '../../lib/centreData/goWhere'
import type { CentreRecord, ClosureRecord, DatasetSource } from '../../lib/centreData/models'
import { availabilityOn, type Availability } from '../search/logic/availability'
import { todayIso } from '../../lib/dates'

export type HomeFavourite = { id: string; centre: CentreRecord | null; availability: Availability; closure?: ClosureRecord; source?: DatasetSource }

/**
 * Reads the authenticated owner's favourites and resolves their current public location records.
 * Inputs are the Firebase user and an optional abort signal. Results include each matched
 * closure and dataset source for local details. No saved records are changed.
 * A failed favourites read rejects. Failed public data reads retain saved identifiers with
 * unavailable details and closure status, so the UI can distinguish missing data from an empty list.
 */
export async function loadHomeFavourites(user: User, signal?: AbortSignal): Promise<HomeFavourite[]> {
  const saved = await listFavourites(user)
  signal?.throwIfAborted()
  if (!saved.length) return []
  const [discovery, merchants] = await Promise.allSettled([
    saved.some(item => !item.centreId.startsWith('gw_')) ? getCentreData().fetchDiscoveryData(signal) : Promise.resolve(null),
    saved.some(item => item.centreId.startsWith('gw_')) ? loadGoWhere(signal) : Promise.resolve([]),
  ])
  signal?.throwIfAborted()
  const data = discovery.status === 'fulfilled' ? discovery.value : null
  const records = new Map([...(data?.centres ?? []), ...(merchants.status === 'fulfilled' ? merchants.value : [])].map(centre => [centre.id, centre]))
  const now = new Date()
  return [...saved].sort((a, b) => b.savedAt.toMillis() - a.savedAt.toMillis()).map(item => ({
    id: item.centreId,
    centre: records.get(item.centreId) ?? null,
    closure: data?.closuresByCentreId.get(item.centreId),
    source: records.get(item.centreId)?.source ?? data?.centresSource,
    availability: availabilityOn({ closure: data?.closuresByCentreId.get(item.centreId), source: data?.closuresSource, selectedDate: todayIso(now), now }),
  }))
}
