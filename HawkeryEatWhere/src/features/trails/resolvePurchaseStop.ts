import type { TrailStop } from './trailSeed'

export type ActiveTrailState = { trailId: string, stops: TrailStop[], completedStopIds: string[] }

// Pure mapping from a committed purchase to a trail stop.
// Returns the first stop that offers a qualifying purchase at the purchase centre and is not yet completed.
// purchaseCentreId is the merchant seed centre label recorded on the purchase.
// Returns null when no stop matches, so the caller leaves trail progress unchanged.
export function resolvePurchaseStop(
  activeTrail: ActiveTrailState | null,
  purchaseCentreId: string,
): { trailId: string, stopId: string } | null {
  if (!activeTrail) return null
  const done = new Set(activeTrail.completedStopIds)
  const match = activeTrail.stops.find(
    (stop) =>
      stop.qualifyingPurchase?.merchantCentreId === purchaseCentreId &&
      !done.has(stop.stopId),
  )
  return match ? { trailId: activeTrail.trailId, stopId: match.stopId } : null
}
