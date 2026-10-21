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
import { auth } from '../../lib/firebase'
import { loadRewardsSnapshot } from './rewardsService'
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
  // True when loading failed because of the service, so the screen offers a retry.
  canRetry: boolean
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

// ponytail: the seeded wallet and history are demo data for stub mode only. With the
// real Functions they are replaced by the records read from Firestore on load.
let model: RewardsModel = {
  mode: 'loading',
  pointsBalance: SEED_POINTS,
  vouchers: seedVouchers(now),
  history: seedHistory(now),
  notice: null,
  canRetry: false,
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

const PREVIEW_SIGNED_OUT = 'Sign in to redeem rewards. You are viewing a preview of the catalogue.'
const PREVIEW_UNAVAILABLE = 'Your Hawker Points could not be loaded right now. You are viewing a preview.'

// Loads the rewards state once per app session. Called from the screen on mount.
// With the real Functions it reads the committed balance, vouchers and history from
// Firestore and never awards points. In stub mode the in memory store starts every
// user at zero, so a fixed demo credit is committed through the contract and the
// seeded vouchers and history are shown, to keep redemption testable.
export async function initRewards(): Promise<void> {
  if (initStarted) return
  initStarted = true

  if (import.meta.env.VITE_USE_REAL_FUNCTIONS) {
    const user = auth?.currentUser
    // Never show the stub demo records as if they were this user's real records.
    const empty = { pointsBalance: 0, vouchers: [], history: [] }
    if (!user) {
      set({ mode: 'guest', ...empty, notice: PREVIEW_SIGNED_OUT, canRetry: false })
      return
    }
    try {
      const snapshot = await loadRewardsSnapshot(user)
      set({ mode: 'live', ...snapshot, notice: null, canRetry: false })
    } catch {
      // Keep the catalogue browsable but disable redemption until a retry succeeds.
      set({ mode: 'guest', ...empty, notice: PREVIEW_UNAVAILABLE, canRetry: true })
    }
    return
  }

  const res = await getOperations().awardPoints({
    requestId: SEED_REQUEST_ID,
    payload: { points: SEED_POINTS, reason: 'Simulated demo credit' },
  })
  if (res.ok) {
    set({ mode: 'live', pointsBalance: res.result.pointsBalance, notice: null, canRetry: false })
    return
  }
  const signedOut = res.error.kind === 'unauthenticated'
  set({ mode: 'guest', notice: signedOut ? PREVIEW_SIGNED_OUT : PREVIEW_UNAVAILABLE, canRetry: !signedOut })
}

// Runs the initial load again after a service failure, for the retry button.
export async function retryRewards(): Promise<void> {
  initStarted = false
  set({ mode: 'loading', notice: null, canRetry: false })
  await initRewards()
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
