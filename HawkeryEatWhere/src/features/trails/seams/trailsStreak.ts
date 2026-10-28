// Real Trails Streak Seam. Rewards imports this in place of its stub at merge.
// It reads only the owner's dining streak record and never writes it.

import { doc, getDocFromServer } from 'firebase/firestore'
import type { StreakSummary, TrailsStreakSeam } from '../../rewards/seams/trailsStreak'
import { db } from '../../../lib/firestore'
import { auth } from '../../../lib/firebase'
import { STREAK_WINDOW_MS, lapsedStreakCount } from '../streakTransition'

export const realTrailsStreakSeam: TrailsStreakSeam = {
  // Returns the current dining streak count.
  // A successful read with no record returns zero. A failed read or a missing session rejects,
  // so the caller shows an error state and never treats an unavailable value as zero.
  async getStreak(): Promise<StreakSummary> {
    const uid = auth?.currentUser?.uid
    if (!db || !uid) {
      throw new Error('Dining streak is unavailable. Sign in and try again.')
    }
    const snap = await getDocFromServer(doc(db, 'users', uid, 'streak', 'dining'))
    if (!snap.exists()) return { count: 0 }
    const data = snap.data()
    if (!Number.isInteger(data.count) || data.count < 0) {
      throw new Error('Dining streak record is invalid.')
    }
    // Apply the lapse rule on read, so a streak older than the window shows as zero.
    const lastActivityMs = typeof data.lastActivityMs === 'number' ? data.lastActivityMs : null
    const count = lapsedStreakCount(lastActivityMs, Date.now(), data.count, STREAK_WINDOW_MS)
    return { count }
  },
}
