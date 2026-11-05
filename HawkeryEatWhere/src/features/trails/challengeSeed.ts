// Static Challenge and Badge seed. Challenge definitions are configuration, not per-user records.
// Bonus amounts and badge definitions are fixed here for traceability to the spec.

import type { RewardSpec } from './trailSeed'

export type Challenge = {
  id: string,
  objective: string,
  description: string,
  tasks: string[],
  criteria: { target: number, activity: 'centre_visit' | 'simulated_purchase' },
  demo?: boolean,
  expiryMs: number,
  reward: RewardSpec,
  requiresJoining: boolean,
}

export type BadgeDefinition = { id: string, name: string, description: string }

export const CHALLENGES: Challenge[] = [
  {
    id: 'challenge-five-visits',
    objective: 'Visit five hawker centres',
    description: 'Discover a new favourite dish in every neighbourhood. Explore five different hawker centres and build your own food map.',
    tasks: ['Check in at five different hawker centres after joining.', 'Use location verified check ins on trails. Repeat visits and demo locations do not count.'],
    criteria: { target: 5, activity: 'centre_visit' },
    expiryMs: Date.UTC(2026, 11, 31, 23, 59, 59),
    reward: { kind: 'badge', badgeId: 'badge-five-visits' },
    requiresJoining: true,
  },
  {
    id: 'challenge-weekend-feast',
    objective: 'Make three simulated purchases',
    description: 'Turn your next three hawker meals into a food adventure. Try a new stall or return to an old favourite.',
    tasks: ['Complete three simulated purchases through Scan QR after joining.', 'Each successful simulated purchase counts once.'],
    criteria: { target: 3, activity: 'simulated_purchase' },
    expiryMs: Date.UTC(2026, 11, 31, 23, 59, 59),
    reward: { kind: 'points', points: 30 },
    requiresJoining: true,
  },
  {
    // Expired challenge, used to show the expired state.
    id: 'challenge-september-sprint',
    objective: 'Make five simulated purchases in September',
    description: 'Celebrate September with five tasty pit stops. Make room for familiar flavours and something new.',
    tasks: ['Complete five simulated purchases through Scan QR after joining.', 'Finish before the September challenge deadline.'],
    criteria: { target: 5, activity: 'simulated_purchase' },
    expiryMs: Date.UTC(2026, 8, 30, 23, 59, 59),
    reward: { kind: 'points', points: 40 },
    requiresJoining: true,
  },
  {
    id: 'demo-first-stop',
    objective: 'Your first hawker pit stop',
    description: 'Start small and discover somewhere delicious. One verified hawker centre visit is all it takes.',
    tasks: ["Check in at 1 different hawker centre after joining.", "Use location verified trail check ins. Repeat centres and demo locations do not count."],
    criteria: { target: 1, activity: 'centre_visit' },
    expiryMs: Date.UTC(2027, 11, 31, 15, 59, 59),
    reward: { kind: 'points', points: 10 },
    requiresJoining: true,
    demo: true,
  },
  {
    id: 'demo-centre-duo',
    objective: 'Two centres, twice the flavour',
    description: 'Explore two different hawker centres and find a favourite at each.',
    tasks: ["Check in at 2 different hawker centres after joining.", "Use location verified trail check ins. Repeat centres and demo locations do not count."],
    criteria: { target: 2, activity: 'centre_visit' },
    expiryMs: Date.UTC(2027, 11, 31, 15, 59, 59),
    reward: { kind: 'points', points: 20 },
    requiresJoining: true,
    demo: true,
  },
  {
    id: 'demo-island-explorer',
    objective: 'Three neighbourhood discoveries',
    description: 'Take your appetite beyond your usual haunts. Explore three different hawker centres.',
    tasks: ["Check in at 3 different hawker centres after joining.", "Use location verified trail check ins. Repeat centres and demo locations do not count."],
    criteria: { target: 3, activity: 'centre_visit' },
    expiryMs: Date.UTC(2027, 11, 31, 15, 59, 59),
    reward: { kind: 'points', points: 35 },
    requiresJoining: true,
    demo: true,
  },
  {
    id: 'demo-one-more-bite',
    objective: 'One more bite',
    description: 'Make your next meal the start of a new food adventure.',
    tasks: ["Complete 1 simulated purchase through Scan QR after joining.", "Each successful simulated purchase counts once."],
    criteria: { target: 1, activity: 'simulated_purchase' },
    expiryMs: Date.UTC(2027, 11, 31, 15, 59, 59),
    reward: { kind: 'points', points: 10 },
    requiresJoining: true,
    demo: true,
  },
  {
    id: 'demo-five-feast',
    objective: 'Five meal food quest',
    description: 'Build a tasty collection of five meals, from familiar comfort food to new discoveries.',
    tasks: ["Complete 5 simulated purchases through Scan QR after joining.", "Each successful simulated purchase counts once."],
    criteria: { target: 5, activity: 'simulated_purchase' },
    expiryMs: Date.UTC(2027, 11, 31, 15, 59, 59),
    reward: { kind: 'points', points: 50 },
    requiresJoining: true,
    demo: true,
  },
  {
    id: 'demo-ten-tastes',
    objective: 'Ten tastes to remember',
    description: 'Set out on a longer food quest and make ten meals worth remembering.',
    tasks: ["Complete 10 simulated purchases through Scan QR after joining.", "Each successful simulated purchase counts once."],
    criteria: { target: 10, activity: 'simulated_purchase' },
    expiryMs: Date.UTC(2027, 11, 31, 15, 59, 59),
    reward: { kind: 'points', points: 90 },
    requiresJoining: true,
    demo: true,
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

/** Validates a Firestore catalogue document and returns supported challenge fields, or throws for invalid criteria or rewards. */
export function parseChallenge(id: string, raw: unknown): Challenge {
  const isId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value)
  const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= max
  if (!isId(id) || !raw || typeof raw !== 'object') throw new Error('A challenge definition is invalid.')
  const data = raw as Record<string, unknown>
  const criteria = data.criteria as Challenge['criteria'] | undefined
  const reward = data.reward as Challenge['reward'] | undefined
  if (!isText(data.objective, 180) || !isText(data.description, 1000)
    || !Array.isArray(data.tasks) || data.tasks.length < 1 || data.tasks.length > 10 || !data.tasks.every(task => isText(task, 500))
    || !Number.isSafeInteger(data.expiryMs) || (data.expiryMs as number) <= 0
    || typeof data.requiresJoining !== 'boolean' || (data.demo !== undefined && typeof data.demo !== 'boolean')
    || !criteria || !Number.isSafeInteger(criteria.target) || criteria.target < 1 || criteria.target > 1000
    || !['centre_visit', 'simulated_purchase'].includes(criteria.activity)
    || !reward || !(reward.kind === 'badge' && isId(reward.badgeId)
      || reward.kind === 'points' && Number.isSafeInteger(reward.points) && reward.points > 0 && reward.points <= 1000)) {
    throw new Error('A challenge definition is invalid.')
  }
  return {
    id, objective: data.objective, description: data.description, tasks: data.tasks as string[],
    criteria: { target: criteria.target, activity: criteria.activity }, expiryMs: data.expiryMs as number,
    reward: reward.kind === 'badge' ? { kind: 'badge', badgeId: reward.badgeId } : { kind: 'points', points: reward.points },
    requiresJoining: data.requiresJoining, ...(data.demo !== undefined ? { demo: data.demo as boolean } : {}),
  }
}
