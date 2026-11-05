// Pure Dining Streak rules. Times are epoch milliseconds.

// Dining Streak window. A qualifying activity within this gap continues the streak.
export const STREAK_WINDOW_MS = 24 * 60 * 60 * 1000

// Returns the streak count after a qualifying activity at nowMs.
// A missing last activity, or a gap larger than the window, starts a new streak at one.
// Repeated activity on the same Singapore calendar day keeps the current count.
export function streakTransition(
  lastActivityMs: number | null,
  nowMs: number,
  currentCount: number,
  windowMs: number,
): number {
  if (lastActivityMs === null || nowMs - lastActivityMs > windowMs) return 1
  const day = (time: number) => Math.floor((time + 8 * 60 * 60 * 1000) / 86_400_000)
  return day(nowMs) > day(lastActivityMs) ? currentCount + 1 : currentCount
}

// Returns the count to show when the streak is read without new activity.
// A lapse past the window resets the count to zero.
export function lapsedStreakCount(
  lastActivityMs: number | null,
  nowMs: number,
  currentCount: number,
  windowMs: number,
): number {
  if (lastActivityMs === null) return 0
  if (nowMs - lastActivityMs > windowMs) return 0
  return currentCount
}
