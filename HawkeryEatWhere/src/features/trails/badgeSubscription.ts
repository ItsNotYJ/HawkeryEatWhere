import { collection, onSnapshot } from 'firebase/firestore'
import { db } from '../../lib/firestore'
import { TRAILS } from './trailSeed'

/**
 * Watches the authenticated owner's committed badge records and reports newly earned IDs.
 * The first server snapshot establishes existing badges without replaying celebrations.
 * Cached and pending writes cannot trigger an award. Returns listener cleanup.
 * Listener failures are reported to the caller without inventing earned badges.
 */
export function subscribeToBadgeAwards(uid: string, onEarned: (ids: string[]) => void, onError: () => void): () => void {
  if (!db) return () => {}
  let seen: Set<string> | undefined
  return onSnapshot(collection(db, 'users', uid, 'badges'), { includeMetadataChanges: true }, snapshot => {
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return
    const ids = snapshot.docs.map(doc => doc.id)
    if (seen) {
      const added = ids.filter(id => !seen!.has(id))
      ids.forEach(id => seen!.add(id))
      if (added.length) onEarned(added)
    } else seen = new Set(ids)
  }, onError)
}

export type CompletedTrailStop = { trailId: string; stopId: string }

/**
 * Watches the owner's committed trail stops and reports newly completed checkpoints.
 * The first server snapshot is a baseline. Cached or pending writes never celebrate.
 * A restarted trail with cleared progress can celebrate its stops again. Returns listener cleanup.
 * Listener failures call onError without inventing completed stops.
 */
export function subscribeToTrailStops(uid: string, onCompleted: (stops: CompletedTrailStop[]) => void, onError: () => void): () => void {
  if (!db) return () => {}
  const seen = new Map<string, Set<string>>()
  let initialised = false
  return onSnapshot(collection(db, 'users', uid, 'userTrails'), { includeMetadataChanges: true }, snapshot => {
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return
    const completed: CompletedTrailStop[] = []
    for (const doc of snapshot.docs) {
      const trail = TRAILS.find(item => item.id === doc.id)
      const ids: unknown = doc.data().completedStopIds
      if (!trail || !Array.isArray(ids) || !ids.every(id => typeof id === 'string')) continue
      const current = new Set(trail.stops.filter(stop => ids.includes(stop.stopId)).map(stop => stop.stopId))
      if (initialised) {
        for (const stopId of current) {
          if (!seen.get(doc.id)?.has(stopId)) completed.push({ trailId: doc.id, stopId })
        }
      }
      seen.set(doc.id, current)
    }
    initialised = true
    if (completed.length) onCompleted(completed)
  }, onError)
}
