// src/features/rewards/rewardsService.ts
// Firestore adapter for the Rewards feature when the real Functions are in use.
// It only reads. The points balance, point history and reward vouchers are Protected
// Records written by the trusted rewards Functions, and the Firestore rules let the
// signed in owner read them and nobody write them.

import type { User } from 'firebase/auth'
import { collection, doc, getDoc, getDocs, limit, orderBy, query, type Timestamp } from 'firebase/firestore'
import { db } from '../../lib/firestore'
import type { PointsEntry, WalletVoucher } from './rewardsData'

// ponytail: only the newest entries are read, which is enough for the Points tab.
// Upgrade trigger, add paging if users need their full history.
const HISTORY_LIMIT = 50

export type RewardsSnapshot = {
  pointsBalance: number
  vouchers: WalletVoucher[]
  history: PointsEntry[]
}

function userDoc(user: User) {
  if (!db) throw new Error('Firestore is not configured. Check the VITE_FIREBASE_* settings.')
  return doc(db, 'users', user.uid)
}

/**
 * Reads the signed in user's points balance, reward vouchers and recent point history.
 * Input is the authenticated Firebase user. A missing points record means zero points.
 * A voucher is used when the purchase Function has applied it, expired when its expiry
 * has passed, and available otherwise. Firestore errors are passed to the caller.
 */
export async function loadRewardsSnapshot(user: User, now = Date.now()): Promise<RewardsSnapshot> {
  const owner = userDoc(user)
  const [points, vouchers, events] = await Promise.all([
    getDoc(doc(owner, 'loyalty', 'points')),
    getDocs(query(collection(owner, 'vouchers'), orderBy('issuedAt', 'desc'))),
    getDocs(query(collection(owner, 'pointEvents'), orderBy('at', 'desc'), limit(HISTORY_LIMIT))),
  ])

  const balance = points.data()?.pointsBalance
  return {
    pointsBalance: Number.isSafeInteger(balance) && balance >= 0 ? balance : 0,
    vouchers: vouchers.docs.map((d) => {
      const v = d.data()
      const expiresAt = (v.expiry as Timestamp).toMillis()
      return {
        voucherId: d.id,
        rewardId: v.rewardId,
        title: v.title,
        costPoints: v.costPoints,
        faceValueCents: v.valueCents > 0 ? v.valueCents : undefined,
        issuedAt: (v.issuedAt as Timestamp).toMillis(),
        expiresAt,
        status: v.used ? 'used' : expiresAt <= now ? 'expired' : 'available',
      }
    }),
    history: events.docs.map((d) => {
      const e = d.data()
      return { id: d.id, delta: e.points, reason: e.reason, at: (e.at as Timestamp).toMillis() }
    }),
  }
}
