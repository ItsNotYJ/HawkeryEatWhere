// src/features/rewards/rewardsData.ts
// Static, simulated reward data for the Rewards feature. All values are simulated
// for this project (no real money, no official CDC value). The reward catalogue,
// membership tiers, badges and dining streak are mock data; redemptions commit
// through the Cross-Feature Contract (see rewardsStore.ts). Covers the display
// data for Browse Rewards (UC-32), View Reward Details (UC-26), View Hawker Points
// (UC-27), Manage Reward Wallet (UC-28) and View Badges and Streaks (UC-29).

export type RewardCategory = 'Food' | 'Drinks' | 'Vouchers' | 'Merch'

export type Reward = {
  id: string
  title: string
  description: string
  costPoints: number
  category: RewardCategory
  validityDays: number
  available: boolean
  // Simulated monetary face value in integer cents, for voucher-style rewards only.
  faceValueCents?: number
}

export type VoucherStatus = 'available' | 'used' | 'expired'

export type WalletVoucher = {
  voucherId: string
  rewardId: string
  title: string
  costPoints: number
  faceValueCents?: number
  issuedAt: number // epoch ms
  expiresAt: number // epoch ms
  status: VoucherStatus
}

export type PointsEntry = {
  id: string
  delta: number // positive earned, negative spent
  reason: string
  at: number // epoch ms
}

export type Badge = {
  id: string
  name: string
  description: string
  emoji: string
  earned: boolean
}

// Starting simulated Hawker Points balance, so the feature is demonstrable before
// the purchase feature credits real points. Seeded through the contract on first
// load (rewardsStore.initRewards).
export const SEED_POINTS = 1250

// --- Reward catalogue (UC-32 / UC-26) ---

export const CATALOGUE: readonly Reward[] = [
  {
    id: 'r_drink_upsize',
    title: 'Drink Upsize',
    description: 'Upsize any drink to a large at participating hawker drink stalls.',
    costPoints: 80,
    category: 'Drinks',
    validityDays: 30,
    available: true,
  },
  {
    id: 'r_kopi',
    title: 'Free Kopi or Teh',
    description: 'Redeem one local coffee or tea at participating stalls.',
    costPoints: 150,
    category: 'Drinks',
    validityDays: 30,
    available: true,
  },
  {
    id: 'r_dessert',
    title: 'Free Local Dessert',
    description: 'A bowl of chendol or ice kacang at selected dessert stalls.',
    costPoints: 250,
    category: 'Food',
    validityDays: 45,
    available: true,
  },
  {
    id: 'r_chickenrice',
    title: '$1 off Chicken Rice',
    description: 'One dollar off a plate of chicken rice at participating stalls.',
    costPoints: 300,
    category: 'Food',
    validityDays: 45,
    available: true,
    faceValueCents: 100,
  },
  {
    id: 'r_voucher2',
    title: '$2 Hawker Voucher',
    description: 'A simulated $2 voucher usable at any participating hawker stall.',
    costPoints: 500,
    category: 'Vouchers',
    validityDays: 60,
    available: true,
    faceValueCents: 200,
  },
  {
    id: 'r_voucher5',
    title: '$5 Hawker Voucher',
    description: 'A simulated $5 voucher usable at any participating hawker stall.',
    costPoints: 1200,
    category: 'Vouchers',
    validityDays: 60,
    available: true,
    faceValueCents: 500,
  },
  {
    id: 'r_tote',
    title: 'HawkeryEatWhere Tote Bag',
    description: 'A limited-edition cotton tote. Currently out of stock.',
    costPoints: 2000,
    category: 'Merch',
    validityDays: 90,
    available: false,
  },
]

export const CATEGORIES: readonly ('All' | RewardCategory)[] = [
  'All',
  'Food',
  'Drinks',
  'Vouchers',
  'Merch',
]

// --- Membership tiers (UC-27) ---

export type Tier = { name: string; min: number }

export const TIERS: readonly Tier[] = [
  { name: 'Bronze', min: 0 },
  { name: 'Silver', min: 1000 },
  { name: 'Gold', min: 2500 },
  { name: 'Platinum', min: 5000 },
]

export type TierProgress = {
  current: Tier
  next: Tier | null
  pointsToNext: number
  // Fraction 0..1 through the current tier band, for the progress bar.
  fraction: number
}

// Resolves a points balance to its tier and progress toward the next tier (UC-27).
export function tierFor(points: number): TierProgress {
  let currentIndex = 0
  for (let i = 0; i < TIERS.length; i += 1) {
    if (points >= TIERS[i].min) currentIndex = i
  }
  const current = TIERS[currentIndex]
  const next = currentIndex < TIERS.length - 1 ? TIERS[currentIndex + 1] : null
  if (!next) return { current, next: null, pointsToNext: 0, fraction: 1 }
  const band = next.min - current.min
  const into = points - current.min
  return {
    current,
    next,
    pointsToNext: Math.max(0, next.min - points),
    fraction: band > 0 ? Math.min(1, Math.max(0, into / band)) : 1,
  }
}

// --- Badges and streak (UC-29) ---

export const BADGES: readonly Badge[] = [
  { id: 'b_first_bite', name: 'First Bite', description: 'Completed your first simulated purchase.', emoji: '🍜', earned: true },
  { id: 'b_kopi', name: 'Kopi Connoisseur', description: 'Bought 10 drinks at hawker stalls.', emoji: '☕', earned: true },
  { id: 'b_explorer', name: 'Centre Explorer', description: 'Visited 5 different hawker centres.', emoji: '🗺️', earned: true },
  { id: 'b_trailblazer', name: 'Trailblazer', description: 'Completed a full Hawker Trail.', emoji: '🥾', earned: false },
  { id: 'b_regular', name: 'Regular', description: 'Keep a 30-day dining streak.', emoji: '🔥', earned: false },
]

export const STREAK = {
  current: 4,
  best: 9,
  qualifyingAction: 'Dine at any hawker centre today to keep your streak going.',
}

// --- Seed points history (UC-27). Display-only simulated records; live redemptions
// are appended by rewardsStore. ---

const DAY = 86_400_000

export function seedHistory(now: number): PointsEntry[] {
  return [
    { id: 'h_seed', delta: SEED_POINTS, reason: 'Welcome bonus', at: now - 20 * DAY },
    { id: 'h_lunch', delta: 12, reason: 'Purchase at Maxwell Food Centre', at: now - 6 * DAY },
    { id: 'h_dinner', delta: 8, reason: 'Purchase at Chinatown Complex', at: now - 2 * DAY },
  ]
}

// --- Seed reward wallet (UC-28). Two prior simulated vouchers so the wallet and its
// status filter are demonstrable immediately. ---

export function seedVouchers(now: number): WalletVoucher[] {
  return [
    {
      voucherId: 'vch_seed_used',
      rewardId: 'r_kopi',
      title: 'Free Kopi or Teh',
      costPoints: 150,
      issuedAt: now - 10 * DAY,
      expiresAt: now + 20 * DAY,
      status: 'used',
    },
    {
      voucherId: 'vch_seed_expired',
      rewardId: 'r_dessert',
      title: 'Free Local Dessert',
      costPoints: 250,
      issuedAt: now - 70 * DAY,
      expiresAt: now - 10 * DAY,
      status: 'expired',
    },
  ]
}
