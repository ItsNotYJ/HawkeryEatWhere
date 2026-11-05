// Pure display helpers shared by the Trails screen and trail details.
import { BADGES } from './challengeSeed'
import type { Trail } from './trailSeed'
import type { TrailStatus, UserTrail } from './trailsService'

export type Feedback = { tone: 'success' | 'error' | 'info', text: string }

export const formatDate = (ms: number) =>
  new Date(ms).toLocaleDateString('en-SG', { day: 'numeric', month: 'short', year: 'numeric' })

// Trails owns the badge catalogue and preserves names for existing earned records.
export const badgeName = (id: string) =>
  BADGES.find((b) => b.id === id)?.name ?? id

// Shows an active or paused trail past its end as expired. The server records it on the next commit.
export function displayStatus(userTrail: UserTrail, trail: Trail, now: number): TrailStatus {
  const open = userTrail.status === 'active' || userTrail.status === 'paused'
  return open && now > trail.validityEndMs ? 'expired' : userTrail.status
}

export const STATUS_LABEL: Record<TrailStatus, string> = {
  active: 'Active',
  paused: 'Paused',
  completed: 'Completed',
  abandoned: 'Abandoned',
  expired: 'Expired',
}
