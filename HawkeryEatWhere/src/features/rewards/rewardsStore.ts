// Account rewards are read from Firestore. Only trusted Functions change them.

import { onAuthStateChanged } from 'firebase/auth'
import { getOperations } from '../../contract/provider'
import { auth } from '../../lib/firebase'
import { loadRewardsSnapshot } from './rewardsService'
import { TIERS, type PointsEntry, type Reward, type WalletVoucher } from './rewardsData'
import { loadMembershipTier } from './membershipService'

export type RewardsMode = 'loading' | 'live' | 'guest'

export type RewardsModel = {
  mode: RewardsMode
  pointsBalance: number
  pointsEarnedYear: number
  badges: string[]
  streak: { current: number; best: number }
  vouchers: WalletVoucher[]
  history: PointsEntry[]
  notice: string | null
  // True when loading failed because of the service, so the screen offers a retry.
  canRetry: boolean
}

export type RedeemOutcome =
  | { ok: true; voucher: WalletVoucher }
  | { ok: false; reason: 'guest' | 'conflict' | 'validation' | 'unauthenticated' | 'internal' | 'missing_request_id' }

function newRequestId(prefix: string): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2)}`
}

const emptyModel: RewardsModel = {
  mode: 'loading',
  pointsBalance: 0,
  pointsEarnedYear: 0,
  badges: [],
  streak: { current: 0, best: 0 },
  vouchers: [],
  history: [],
  notice: null,
  canRetry: false,
}
let model = emptyModel
let generation = 0
let ownerUid: string | null = null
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
  listeners.forEach((listener) => listener())
}

/**
 * Reads the current account from Firestore without awarding welcome points.
 * No inputs or returned data. Missing points records mean zero. Read failures
 * clear account values and expose a retry notice. Older requests are ignored.
 * Missing annual tier vouchers reconcile after points are visible. Perk failures preserve loaded rewards.
 */
export async function initRewards(): Promise<void> {
  const requestGeneration = ++generation
  const user = auth?.currentUser
  ownerUid = user?.uid ?? null
  set(emptyModel)
  if (!user) {
    set({ mode: 'guest', notice: 'Sign in to view your rewards.' })
    return
  }
  try {
    await Promise.race([user.getIdToken(), new Promise((_, reject) => setTimeout(() => reject(new Error('Authentication timed out.')), 10000))])
    const snapshot = await Promise.race([loadRewardsSnapshot(user), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Rewards timed out.')), 10000))])
    if (requestGeneration !== generation || auth?.currentUser?.uid !== user.uid) return
    set({ mode: 'live', ...snapshot })
    const year = new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCFullYear()
    const missingPerks = TIERS.some(tier => tier.voucherCents > 0 && snapshot.pointsEarnedYear >= tier.min
      && !snapshot.vouchers.some(voucher => voucher.voucherId === `tier_${year}_${tier.name}`))
    if (['true', '1'].includes(import.meta.env.VITE_USE_REAL_FUNCTIONS) && missingPerks) {
      try {
        await loadMembershipTier(user.uid)
        if (requestGeneration !== generation || auth?.currentUser?.uid !== user.uid) return
        const updated = await loadRewardsSnapshot(user)
        if (requestGeneration !== generation || auth?.currentUser?.uid !== user.uid) return
        set({ vouchers: updated.vouchers })
      } catch {
        if (requestGeneration !== generation || auth?.currentUser?.uid !== user.uid) return
        set({ notice: 'Your points are ready, but membership vouchers could not be updated. Please retry.', canRetry: true })
      }
    }
  } catch (error) {
    if (requestGeneration !== generation || auth?.currentUser?.uid !== user.uid) return
    set({ mode: 'guest', notice: String(error).includes('auth/') || String(error).includes('Authentication') ? 'Your sign-in session could not be refreshed. Check your connection or browser blocking settings, then sign in again.' : 'Your rewards could not be loaded. Please try again.', canRetry: true })
  }
}

/**
 * Observes account changes while the rewards screen is mounted.
 * No inputs. Returns cleanup that clears account data and ignores pending reads.
 * Loading and error states are published through the rewards model.
 */
export function observeRewards(): () => void {
  const unsubscribe = auth
    ? onAuthStateChanged(auth, () => { void initRewards() })
    : undefined
  if (!auth) void initRewards()
  return () => {
    unsubscribe?.()
    generation++
    ownerUid = null
    set(emptyModel)
  }
}

// Retries the current account read after a service failure.
export async function retryRewards(): Promise<void> {
  await initRewards()
}

// Redemption (UC-33).

// Commits a redemption through the contract. On success it applies the committed
// balance, adds the issued voucher to the wallet and records the redemption in the
// history. Input is the selected reward. Returns the new voucher, or the contract
// error kind. On any failure nothing changes, matching the all or nothing guarantee.
export async function redeemReward(reward: Reward): Promise<RedeemOutcome> {
  if (model.mode !== 'live') return { ok: false, reason: 'guest' }
  if (!ownerUid || auth?.currentUser?.uid !== ownerUid) return { ok: false, reason: 'unauthenticated' }
  const requestGeneration = generation

  const requestId = newRequestId('redeem')

  const res = await getOperations().redeemReward({
    requestId,
    payload: { rewardId: reward.id, costPoints: reward.costPoints },
  })

  if (requestGeneration !== generation || auth?.currentUser?.uid !== ownerUid) {
    return { ok: false, reason: 'unauthenticated' }
  }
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
    pointsEarnedYear: model.pointsEarnedYear,
    vouchers: [voucher, ...model.vouchers],
    history: [
      { id: requestId, delta: -reward.costPoints, reason: `Redeemed ${reward.title}`, source: { kind: 'voucher', id: voucher.voucherId }, balanceAfter: res.result.pointsBalance, at: issuedAt },
      ...model.history,
    ],
  })

  return { ok: true, voucher }
}
