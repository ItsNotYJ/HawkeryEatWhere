// src/features/rewards/rewardsService.ts
// Firestore adapter for account rewards in every application mode.
// It initializes a missing balance at zero and reads account records. The points balance, point history and reward vouchers are Protected
// Records written by the trusted rewards Functions, and the Firestore rules let the
// signed in owner read them and nobody write them.

import type { User } from 'firebase/auth'
import { collection, doc, runTransaction, getDocFromServer, getDocsFromServer, limit, orderBy, query, type Timestamp } from 'firebase/firestore'
import { db } from '../../lib/firestore'
import type { PointsEntry, WalletVoucher } from './rewardsData'

// ponytail: only the newest entries are read, which is enough for the Points tab.
// Upgrade trigger, add paging if users need their full history.
const HISTORY_LIMIT = 50

export type RewardsSnapshot = {
  pointsBalance: number
  pointsEarnedYear: number
  badges: string[]
  streak: { current: number; best: number }
  vouchers: WalletVoucher[]
  history: PointsEntry[]
}

function userDoc(user: User) {
  if (!db) throw new Error('Firestore is not configured. Check the VITE_FIREBASE_* settings.')
  return doc(db, 'users', user.uid)
}

/**
 * Reads the signed in user's points balance, reward vouchers and recent point history.
 * Input is the authenticated Firebase user and an optional current time in milliseconds.
 * Creates a missing points record at exactly zero. Existing balances stay unchanged.
 * Rules deny every subsequent client balance change. Reads require the server.
 * A voucher is used when the purchase Function has applied it, expired when its expiry
 * has passed, and available otherwise. Invalid balances and Firestore errors reject.
 */
export async function loadRewardsSnapshot(user: User, now = Date.now()): Promise<RewardsSnapshot> {
  const owner = userDoc(user)
  const pointsRef = doc(owner, 'loyalty', 'points')
  // Read once before attempting a zero balance create.
  const initialPoints = await getDocFromServer(pointsRef)
  if (!initialPoints.exists()) {
    await runTransaction(pointsRef.firestore, async (transaction) => {
      if (!(await transaction.get(pointsRef)).exists()) {
        transaction.set(pointsRef, { pointsBalance: 0, simulated: true })
      }
    })
  }
  const [points, vouchers, events, badges, streak] = await Promise.all([
    initialPoints.exists() ? initialPoints : getDocFromServer(pointsRef),
    getDocsFromServer(query(collection(owner, 'vouchers'), orderBy('issuedAt', 'desc'))),
    getDocsFromServer(query(collection(owner, 'pointEvents'), orderBy('at', 'desc'), limit(HISTORY_LIMIT))),
    getDocsFromServer(collection(owner, 'badges')),
    getDocFromServer(doc(owner, 'progress', 'streak')),
  ])

  const year = new Date(now + 8 * 60 * 60 * 1000).getUTCFullYear()
  const data = points.exists() ? points.data() : undefined
  const balance = data?.year && data.year !== year ? 0 : data ? data.pointsBalance : 0
  const pointsEarnedYear = data?.year === year ? data.pointsEarnedYear ?? 0 : data?.year ? 0 : balance
  if (!Number.isSafeInteger(balance) || balance < 0) throw new Error('Invalid Hawker Points balance.')
  if (!Number.isSafeInteger(pointsEarnedYear) || pointsEarnedYear < 0) throw new Error('Invalid yearly points.')
  const streakData = streak.data()
  const today = new Date(now + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
  const streakCurrent = streakData?.lastDay && Date.parse(today) - Date.parse(streakData.lastDay) > 86_400_000 ? 0 : streakData?.current ?? 0
  return {
    pointsBalance: balance,
    pointsEarnedYear,
    badges: badges.docs.map((d) => d.id),
    streak: { current: streakCurrent, best: streakData?.best ?? 0 },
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
