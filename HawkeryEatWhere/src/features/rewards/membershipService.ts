import { getFunctions, httpsCallable } from 'firebase/functions'
import { firebaseApp } from '../../lib/firebase'
import { requireOwner, usesRealPayments } from '../qrpayment/cdcWalletService'
import { stubStore } from '../../contract/stubs/stubs'
import { tierFor, type Tier } from './rewardsData'
import type { OperationResult } from '../../contract/featureInterfaces'

/** Reads the authenticated owner current tier and reconciles annual free vouchers on the server. Service failures reject so checkout cannot guess a discount. */
export async function loadMembershipTier(uid: string): Promise<Tier> {
  requireOwner(uid)
  if (!usesRealPayments) {
    const year = new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCFullYear()
    const start = Date.UTC(year, 0, 1) - 8 * 60 * 60 * 1000
    const end = Date.UTC(year + 1, 0, 1) - 8 * 60 * 60 * 1000
    const earned = (stubStore.get(uid)?.transactions ?? []).filter(record => record.at !== undefined && record.at >= start && record.at < end).reduce((sum, record) => sum + record.pointsEarned, 0)
    return tierFor(earned).current
  }
  if (!firebaseApp) throw new Error('Firebase is unavailable.')
  const response = await httpsCallable<undefined, OperationResult<{ pointsEarnedYear: number }>>(getFunctions(firebaseApp), 'syncMembershipPerks')()
  if (!response.data.ok) throw new Error('Membership perks are unavailable. Please retry.')
  return tierFor(response.data.result.pointsEarnedYear).current
}
