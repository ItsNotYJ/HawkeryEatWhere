// src/features/rewards/rewardsStore.ts
// Session-scoped view model for the Rewards feature, wired to the Cross-Feature
// Contract (src/contract). The contract is the trusted committer: redemptions go
// through redeemReward so Hawker Points are deducted and a voucher is issued in one
// atomic, idempotent operation (UC-33). This store holds only the display state the
// contract exposes no read for (balance, wallet, points history) and survives the
// screen remounting when the user switches tabs.
//
// All values are simulated. The stub implementation (VITE_USE_REAL_FUNCTIONS unset)
// enforces the same guards as the real Functions, so behaviour matches before the
// swap. An unauthenticated environment (no Firebase project configured, or signed
// out) surfaces as 'guest' mode: the catalogue stays browsable and redemption is
// disabled, which matches every reward use case requiring an authenticated session.

import { getOperations } from '../../contract/provider'
import {
  SEED_POINTS,
  seedHistory,
  seedVouchers,
  type PointsEntry,
  type Reward,
  type WalletVoucher,
} from './rewardsData'

export type RewardsMode = 'loading' | 'live' | 'guest'

export type RewardsModel = {
  mode: RewardsMode
  pointsBalance: number
  vouchers: WalletVoucher[]
  history: PointsEntry[]
  notice: string | null
}

export type RedeemOutcome =
  | { ok: true; voucher: WalletVoucher }
  | { ok: false; reason: 'guest' | 'conflict' | 'validation' | 'unauthenticated' | 'internal' | 'missing_request_id' }

// Fixed request id for the one-time dev seed credit, so remounts and replays never
// double-credit (the contract is idempotent per request id).
const SEED_REQUEST_ID = 'rewards-seed-v1'

const now = Date.now()

let model: RewardsModel = {
  mode: 'loading',
  pointsBalance: SEED_POINTS,
  vouchers: seedVouchers(now),
  history: seedHistory(now),
  notice: null,
}

// --- External store plumbing (consumed by useSyncExternalStore) ---

const listeners = new Set<() => void>()

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getModel(): RewardsModel {
  return model
}

function set(next: Partial<RewardsModel>): void {
  model = { ...model, ...next }
  listeners.forEach((l) => l())
}

// --- Initialisation ---

let initStarted = false

// Seeds the simulated points balance through the contract exactly once per app
// session, then reflects the committed balance. Called from the screen on mount.
export async function initRewards(): Promise<void> {
  if (initStarted) return
  initStarted = true

  const res = await getOperations().awardPoints({
    requestId: SEED_REQUEST_ID,
    payload: { points: SEED_POINTS, reason: 'Welcome bonus' },
  })

  if (res.ok) {
    set({ mode: 'live', pointsBalance: res.result.pointsBalance, notice: null })
    return
  }

  if (res.error.kind === 'unauthenticated') {
    set({
      mode: 'guest',
      pointsBalance: SEED_POINTS,
      notice: 'Sign in to redeem rewards. You are viewing a preview of the catalogue.',
    })
    return
  }

  // Service error: keep the preview browsable but disable redemption.
  set({
    mode: 'guest',
    pointsBalance: SEED_POINTS,
    notice: 'The rewards service is unavailable right now. You are viewing a preview.',
  })
}

// --- Redemption (UC-33) ---

// Commits a redemption through the contract and, on success, deducts points, adds
// the issued voucher to the wallet and records the redemption in the history. On
// any failure nothing changes, matching the contract's all-or-nothing guarantee.
export async function redeemReward(reward: Reward): Promise<RedeemOutcome> {
  if (model.mode !== 'live') return { ok: false, reason: 'guest' }

  const requestId =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `redeem_${Date.now()}_${Math.random().toString(36).slice(2)}`

  const res = await getOperations().redeemReward({
    requestId,
    payload: { rewardId: reward.id, costPoints: reward.costPoints },
  })

  if (!res.ok) return { ok: false, reason: res.error.kind }

  const issuedAt = Date.now()
  const voucher: WalletVoucher = {
    voucherId: res.result.voucherId,
    rewardId: reward.id,
    title: reward.title,
    costPoints: reward.costPoints,
    faceValueCents: reward.faceValueCents,
    issuedAt,
    expiresAt: issuedAt + reward.validityDays * 86_400_000,
    status: 'available',
  }

  set({
    pointsBalance: res.result.pointsBalance,
    vouchers: [voucher, ...model.vouchers],
    history: [
      { id: requestId, delta: -reward.costPoints, reason: `Redeemed ${reward.title}`, at: issuedAt },
      ...model.history,
    ],
  })

  return { ok: true, voucher }
}
