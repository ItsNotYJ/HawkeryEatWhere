// src/features/rewards/rewardsStore.ts
// Session scoped view model for the Rewards feature, wired to the Cross Feature
// Contract in src/contract. The contract is the trusted committer. Redemptions go
// through redeemReward, so Hawker Points are deducted and a voucher is issued in one
// atomic, idempotent operation (UC-33). This store only holds display state that the
// contract has no read operation for, namely the balance, the wallet and the points
// history, and it survives the screen remounting when the user switches tabs.
//
// All values are simulated. The stub implementation, used when VITE_USE_REAL_FUNCTIONS
// is unset, enforces the same guards as the real Functions. An unauthenticated session
// or an unavailable service surfaces as guest mode. The catalogue stays browsable and
// redemption is disabled, which matches every reward use case requiring a session.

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

// Fixed request id for the one time demo credit in stub mode, so remounts and replays
// never credit twice. The contract is idempotent per request id.
const SEED_REQUEST_ID = 'rewards-seed-v1'

function newRequestId(prefix: string): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2)}`
}

const now = Date.now()

let model: RewardsModel = {
  mode: 'loading',
  pointsBalance: SEED_POINTS,
  vouchers: seedVouchers(now),
  history: seedHistory(now),
  notice: null,
}

// External store plumbing, consumed by useSyncExternalStore.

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

// Initialisation.

let initStarted = false

// Loads the points balance once per app session. Called from the screen on mount.
// In stub mode the in memory store starts every user at zero, so a fixed demo credit
// is committed through the contract to make the catalogue redeemable during testing.
// With the real Functions the frontend never awards points. It only reads the
// committed balance.
export async function initRewards(): Promise<void> {
  if (initStarted) return
  initStarted = true

  const ops = getOperations()
  // ponytail: the contract has no read operation, so the balance is read by awarding
  // zero points under a fresh request id, which changes no record. Upgrade trigger,
  // replace with a getPointsBalance read once the contract adds one.
  const res = import.meta.env.VITE_USE_REAL_FUNCTIONS
    ? await ops.awardPoints({ requestId: newRequestId('balance'), payload: { points: 0, reason: 'Balance read' } })
    : await ops.awardPoints({ requestId: SEED_REQUEST_ID, payload: { points: SEED_POINTS, reason: 'Simulated demo credit' } })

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

  // Service error. Keep the preview browsable but disable redemption.
  set({
    mode: 'guest',
    pointsBalance: SEED_POINTS,
    notice: 'The rewards service is unavailable right now. You are viewing a preview.',
  })
}

// Redemption (UC-33).

// Commits a redemption through the contract. On success it applies the committed
// balance, adds the issued voucher to the wallet and records the redemption in the
// history. Input is the selected reward. Returns the new voucher, or the contract
// error kind. On any failure nothing changes, matching the all or nothing guarantee.
export async function redeemReward(reward: Reward): Promise<RedeemOutcome> {
  if (model.mode !== 'live') return { ok: false, reason: 'guest' }

  const requestId = newRequestId('redeem')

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
