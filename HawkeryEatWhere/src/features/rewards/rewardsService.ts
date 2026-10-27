// src/features/rewards/rewardsService.ts
// Firestore adapter for account rewards in every application mode.
// It initializes a missing balance at zero and reads account records. The points balance, point history and reward vouchers are Protected
// Records written by the trusted rewards Functions, and the Firestore rules let the
// signed in owner read them and nobody write them.

import type { User } from 'firebase/auth'
import { collection, doc, runTransaction, getDocFromServer, getDocsFromServer, limit, orderBy, query, where, Timestamp } from 'firebase/firestore'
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
 * Membership uses every positive points event in the Singapore calendar year, independent of balance and history pagination.
 * Creates a missing points record at exactly zero. Existing balances stay unchanged.
 * Rules deny every subsequent client balance change. Reads require the server.
 * A voucher is used when the purchase Function has applied it, expired when its expiry
 * has passed, and available otherwise. History resolves legacy purchase and voucher links.
 * A missing merchant title leaves a readable purchase label. Invalid balances and primary Firestore errors reject.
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
  const year = new Date(now + 8 * 60 * 60 * 1000).getUTCFullYear()
  const yearStart = Date.UTC(year, 0, 1) - 8 * 60 * 60 * 1000
  const yearEnd = Date.UTC(year + 1, 0, 1) - 8 * 60 * 60 * 1000
  const [points, vouchers, events, badges, streak, annualEvents] = await Promise.all([
    initialPoints.exists() ? initialPoints : getDocFromServer(pointsRef),
    getDocsFromServer(query(collection(owner, 'vouchers'), orderBy('issuedAt', 'desc'))),
    getDocsFromServer(query(collection(owner, 'pointEvents'), orderBy('at', 'desc'), limit(HISTORY_LIMIT))),
    getDocsFromServer(collection(owner, 'badges')),
    getDocFromServer(doc(owner, 'progress', 'streak')),
    getDocsFromServer(query(collection(owner, 'pointEvents'), where('at', '>=', Timestamp.fromMillis(yearStart)), where('at', '<', Timestamp.fromMillis(yearEnd)))),
  ])

  const data = points.exists() ? points.data() : undefined
  const balance = data?.year && data.year !== year ? 0 : data ? data.pointsBalance : 0
  // The annual ledger includes legacy purchases whose stored yearly counter was never updated.
  // Spending changes the balance, but only positive credits contribute to membership.
  // shortcut: reads one owner year of events, use a trusted aggregate if annual activity grows large.
  const pointsEarnedYear = annualEvents.docs.reduce((earned, record) => {
    const points = record.data().points
    if (!Number.isSafeInteger(points)) throw new Error('Invalid yearly points.')
    return earned + Math.max(points, 0)
  }, 0)
  if (!Number.isSafeInteger(balance) || balance < 0) throw new Error('Invalid Hawker Points balance.')
  if (!Number.isSafeInteger(pointsEarnedYear) || pointsEarnedYear < 0) throw new Error('Invalid yearly points.')
  const streakData = streak.data()
  const voucherById = new Map(vouchers.docs.map(record => [record.id, record.data()]))
  // Older purchases used the transaction identifier as their reason. Resolve their
  // titles from the same owner's recent purchases without blocking points on failure.
  const legacyPurchases = events.docs.some(record => record.data().reason === record.id && record.data().points >= 0)
    ? await getDocsFromServer(query(collection(owner, 'transactions'), orderBy('at', 'desc'), limit(HISTORY_LIMIT))).catch(() => null)
    : null
  const purchaseById = new Map(legacyPurchases?.docs.map(record => [record.id, record.data()]) ?? [])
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
      const storedSource = e.source && (e.source.kind === 'purchase' || e.source.kind === 'voucher') && typeof e.source.id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(e.source.id) ? e.source : undefined
      const voucher = voucherById.get(storedSource?.kind === 'voucher' ? storedSource.id : d.id)
      const legacyPurchase = e.reason === d.id && e.points >= 0 && /^[A-Za-z0-9_-]{1,128}$/.test(d.id)
      const purchase = purchaseById.get(d.id)
      let reason = typeof e.reason === 'string' && e.reason !== d.id ? e.reason : 'Points activity'
      if (voucher) reason = `Redeemed ${voucher.title}`
      else if (legacyPurchase) reason = typeof purchase?.merchantName === 'string' && purchase.merchantName.trim() ? `Purchase at ${purchase.merchantName}` : 'Purchase points'
      return {
        id: d.id, delta: e.points, at: (e.at as Timestamp).toMillis(),
        reason,
        source: storedSource ?? (voucher ? { kind: 'voucher' as const, id: d.id } : legacyPurchase ? { kind: 'purchase' as const, id: d.id } : undefined),
        balanceAfter: Number.isSafeInteger(e.balanceAfter) && e.balanceAfter >= 0 ? e.balanceAfter : undefined,
      }
    }),
  }
}
