// Static Challenge and Badge seed. Challenge definitions are configuration, not per-user records.
// Bonus amounts and badge definitions are fixed here for traceability to the spec.

import type { RewardSpec } from './trailSeed'

export type Challenge = {
  id: string,
  objective: string,
  criteria: { target: number, activity: string },
  expiryMs: number,
  reward: RewardSpec,
  requiresJoining: boolean,
}

export type BadgeDefinition = { id: string, name: string, description: string }

export const CHALLENGES: Challenge[] = [
  {
    id: 'challenge-five-visits',
    objective: 'Visit five hawker centres',
    criteria: { target: 5, activity: 'centre_visit' },
    expiryMs: Date.UTC(2026, 11, 31, 23, 59, 59),
    reward: { kind: 'badge', badgeId: 'badge-five-visits' },
    requiresJoining: true,
  },
  {
    id: 'challenge-weekend-feast',
    objective: 'Make three simulated purchases',
    criteria: { target: 3, activity: 'simulated_purchase' },
    expiryMs: Date.UTC(2026, 11, 31, 23, 59, 59),
    reward: { kind: 'points', points: 30 },
    requiresJoining: false,
  },
  {
    // Expired challenge, used to show the expired state.
    id: 'challenge-september-sprint',
    objective: 'Make five simulated purchases in September',
    criteria: { target: 5, activity: 'simulated_purchase' },
    expiryMs: Date.UTC(2026, 8, 30, 23, 59, 59),
    reward: { kind: 'points', points: 40 },
    requiresJoining: true,
  },
]

export const BADGES: BadgeDefinition[] = [
  { id: 'badge-heritage-walker', name: 'Heritage Walker', description: 'Completed the Heritage Walk trail' },
  { id: 'badge-five-visits', name: 'Five Centres', description: 'Visited five hawker centres' },
  { id: 'b_first_bite', name: 'First Bite', description: 'Completed your first simulated purchase.' },
  { id: 'b_kopi', name: 'Kopi Connoisseur', description: 'Completed 10 simulated purchases at drink stalls.' },
  { id: 'b_explorer', name: 'Centre Explorer', description: 'Visited 5 different hawker centres.' },
  { id: 'b_trailblazer', name: 'Trailblazer', description: 'Completed a full Hawker Trail.' },
  { id: 'b_regular', name: 'Regular', description: 'Keep a 30-day dining streak.' },
]
