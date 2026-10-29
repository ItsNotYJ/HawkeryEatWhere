// Pure trail completion rules. The server commit uses this, and the UI may use it for an optimistic display.

export type TrailReconcile = { complete: boolean, expired: boolean }

// A trail completes when every required stop is done and the last completion is at or before the validity end.
// It expires when the validity end has passed without completion.
// The caller must check the stored status before granting a reward, so a repeat call grants nothing new.
export function reconcileTrail(
  requiredStopIds: string[],
  completedStopIds: string[],
  lastCompletionMs: number | null,
  validityEndMs: number,
  nowMs: number,
): TrailReconcile {
  const done = new Set(completedStopIds)
  const allRequiredDone = requiredStopIds.length > 0 && requiredStopIds.every((id) => done.has(id))
  // With no recorded completion time, the check uses the current time.
  const completionMs = lastCompletionMs ?? nowMs
  const complete = allRequiredDone && completionMs <= validityEndMs
  const expired = !complete && nowMs > validityEndMs
  return { complete, expired }
}
