import { Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore'
import { TIERS } from '../../src/features/rewards/rewardsData'

/**
 * Reads the owner annual points ledger and tier voucher records before any writes.
 * Returns earned points and deferred voucher writes for the caller atomic commit.
 * Additional points include every trusted award in that commit. Invalid ledger values throw.
 */
export async function prepareMembershipPerks(tx: Transaction, db: Firestore, uid: string, additionalPoints = 0, now = Timestamp.now()) {
  const owner = db.collection('users').doc(uid)
  const year = new Date(now.toMillis() + 8 * 60 * 60 * 1000).getUTCFullYear()
  // shortcut: reads one owner year of events, replace with a trusted aggregate when annual activity grows large.
  const events = await tx.get(owner.collection('pointEvents')
    .where('at', '>=', Timestamp.fromMillis(Date.UTC(year, 0, 1) - 8 * 60 * 60 * 1000))
    .where('at', '<', Timestamp.fromMillis(Date.UTC(year + 1, 0, 1) - 8 * 60 * 60 * 1000)))
  // Use the same ledger as Rewards, including purchases predating the annual counter.
  const earned = events.docs.reduce((sum, event) => {
    const points = event.data().points
    if (!Number.isSafeInteger(points)) throw new Error('Invalid annual points ledger.')
    return sum + Math.max(0, points)
  }, 0)
  if (!Number.isSafeInteger(earned + additionalPoints) || additionalPoints < 0) throw new Error('Invalid annual points total.')
  const eligible = TIERS.filter(tier => tier.voucherCents > 0)
  const vouchers = await Promise.all(eligible.map(tier => tx.get(owner.collection('vouchers').doc(`tier_${year}_${tier.name}`))))
  return {
    earned,
    year,
    apply: (points = additionalPoints) => {
      if (!Number.isSafeInteger(earned + points) || points < 0) throw new Error('Invalid annual points total.')
      eligible.forEach((tier, index) => {
        if (vouchers[index].exists || earned + points < tier.min) return
        const ref = vouchers[index].ref
        tx.create(ref, {
          voucherId: ref.id, rewardId: `r_hew_${tier.voucherCents / 100}`,
          title: `$${tier.voucherCents / 100} ${tier.name} General Voucher`,
          costPoints: 0, valueCents: tier.voucherCents, used: false,
          issuedAt: now, expiry: Timestamp.fromMillis(now.toMillis() + 31 * 86400000),
          membershipYear: year, membershipTier: tier.name, simulated: true,
        })
      })
    },
  }
}
