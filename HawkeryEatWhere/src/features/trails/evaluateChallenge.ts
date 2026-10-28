// Pure challenge evaluation rules. Times are epoch milliseconds.

export type ChallengeEval = { completed: boolean, expired: boolean }

// A challenge completes when progress reaches the target at or before expiry.
// It expires when expiry has passed and the challenge is not completed.
export function evaluateChallenge(
  progress: number,
  criteriaTarget: number,
  expiryMs: number,
  nowMs: number,
): ChallengeEval {
  const metTarget = progress >= criteriaTarget
  const completed = metTarget && nowMs <= expiryMs
  const expired = !completed && nowMs > expiryMs
  return { completed, expired }
}
