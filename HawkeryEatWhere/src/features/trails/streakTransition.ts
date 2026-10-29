// Pure Dining Streak rules. Times are epoch milliseconds.

// Dining Streak window. A qualifying activity within this gap continues the streak.
export const STREAK_WINDOW_MS = 24 * 60 * 60 * 1000

// Returns the streak count after a qualifying activity at nowMs.
// A missing last activity, or a gap larger than the window, starts a new streak at one.
// ponytail: this counts every activity that arrives within the window, so the spec rule
// "at most once per window" is not enforced here. The caller must only pass activities that
// should count. Ceiling, repeat activity inside one window inflates the count. Upgrade path,
// track a period start time and skip activities inside the current period once the team
// confirms the rule.
export function streakTransition(
  lastActivityMs: number | null,
  nowMs: number,
  currentCount: number,
  windowMs: number,
): number {
  if (lastActivityMs === null || nowMs - lastActivityMs > windowMs) return 1
  return currentCount + 1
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
