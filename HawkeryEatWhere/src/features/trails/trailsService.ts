// Client service for the Trails screen.
// It reads only the signed in owner's trail, challenge and badge records, and sends every
// change through advanceChallengeTrailProgress. Rules deny direct client writes to all of them.

import { collection, getDocsFromServer } from 'firebase/firestore'
import { db } from '../../lib/firestore'
import { auth } from '../../lib/firebase'
import { getOperations } from '../../contract/provider'
import type { AdvanceProgressResult, OperationResult, ProgressEvent } from '../../contract/featureInterfaces'

export type TrailStatus = 'active' | 'paused' | 'completed' | 'abandoned' | 'expired'
export type ChallengeStatus = 'joined' | 'active' | 'completed' | 'expired'

export type UserTrail = { trailId: string, status: TrailStatus, completedStopIds: string[] }
export type ChallengeProgress = { challengeId: string, progress: number, status: ChallengeStatus }
export type TrailsProgress = { trails: UserTrail[], challenges: ChallengeProgress[], badgeIds: string[] }

// Read bound for trail, challenge, history and badge loads (R1, R8, R9, R11).
export const LOAD_TIMEOUT_MS = 10_000
// Response bound for a progress commit (R13 AC9).
export const ADVANCE_TIMEOUT_MS = 30_000

const TRAIL_STATUSES: TrailStatus[] = ['active', 'paused', 'completed', 'abandoned', 'expired']
const CHALLENGE_STATUSES: ChallengeStatus[] = ['joined', 'active', 'completed', 'expired']

// Rejects with the message when the promise does not settle within ms.
export function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return Promise.race([promise, new Promise<never>((_, reject) => setTimeout(() => reject(new Error(message)), ms))])
}

/**
 * Reads the signed in user's trails, challenge progress and earned badges from the server.
 * No inputs. Rejects when Firebase is not configured, nobody is signed in, a stored record
 * is malformed, or the read fails. A rejection means nothing should be shown as current.
 */
export async function loadTrailsProgress(): Promise<TrailsProgress> {
  const uid = auth?.currentUser?.uid
  if (!db || !uid) throw new Error('Sign in to see your trail progress.')
  const owner = ['users', uid] as const
  const [trails, challenges, badges] = await Promise.all([
    getDocsFromServer(collection(db, ...owner, 'userTrails')),
    getDocsFromServer(collection(db, ...owner, 'challengeProgress')),
    getDocsFromServer(collection(db, ...owner, 'badges')),
  ])
  return {
    trails: trails.docs.map((d) => {
      const data = d.data()
      if (!TRAIL_STATUSES.includes(data.status) || !Array.isArray(data.completedStopIds)) {
        throw new Error('A stored trail record is invalid.')
      }
      return { trailId: d.id, status: data.status, completedStopIds: data.completedStopIds }
    }),
    challenges: challenges.docs.map((d) => {
      const data = d.data()
      if (!CHALLENGE_STATUSES.includes(data.status) || !Number.isSafeInteger(data.progress)) {
        throw new Error('A stored challenge record is invalid.')
      }
      return { challengeId: d.id, progress: data.progress, status: data.status }
    }),
    badgeIds: badges.docs.map((d) => d.id),
  }
}

// A URL safe unique request ID. Reuse it when retrying the same action so a late success applies once.
export const newRequestId = () => crypto.randomUUID().replaceAll('-', '')

/**
 * Commits one user action through the trusted Function.
 * Inputs are the progress event and its request ID. Returns the contract result.
 * A slow response becomes an internal error, so the caller shows the action as not recorded
 * and can retry with the same request ID.
 */
export async function advanceProgress(event: ProgressEvent, requestId: string): Promise<OperationResult<AdvanceProgressResult>> {
  try {
    return await withTimeout(
      getOperations().advanceChallengeTrailProgress({ requestId, payload: { event } }),
      ADVANCE_TIMEOUT_MS,
      'timeout',
    )
  } catch {
    return { ok: false, error: { kind: 'internal', message: 'No response from the progress service. Your action was not recorded. Try again.' } }
  }
}
