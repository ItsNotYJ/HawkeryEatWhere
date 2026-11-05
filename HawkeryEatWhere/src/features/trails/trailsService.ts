// Client service for the Trails screen.
// It reads only the signed in owner's trail, challenge and badge records, and sends every
// change through advanceChallengeTrailProgress. Rules deny direct client writes to all of them.

import { collection, getDocsFromServer } from 'firebase/firestore'
import { db } from '../../lib/firestore'
import { auth } from '../../lib/firebase'
import { parseChallenge, type Challenge } from './challengeSeed'
import { getOperations } from '../../contract/provider'
import type { AdvanceProgressResult, OperationResult, ProgressEvent } from '../../contract/featureInterfaces'

export type TrailStatus = 'active' | 'paused' | 'completed' | 'abandoned' | 'expired'
export type ChallengeStatus = 'joined' | 'active' | 'completed' | 'expired' | 'abandoned'

export type UserTrail = { trailId: string, status: TrailStatus, completedStopIds: string[] }
export type ChallengeProgress = { challengeId: string, progress: number, status: ChallengeStatus }
export type TrailsProgress = {
  trails: UserTrail[], challenges: ChallengeProgress[], badgeIds: string[], challengeDefinitions: Challenge[],
  unavailable?: Partial<Record<'trails' | 'challenges' | 'badges', string>>,
}

// Read bound for trail, challenge, history and badge loads (R1, R8, R9, R11).
export const LOAD_TIMEOUT_MS = 10_000
// Response bound for a progress commit (R13 AC9).
export const ADVANCE_TIMEOUT_MS = 30_000

const TRAIL_STATUSES: TrailStatus[] = ['active', 'paused', 'completed', 'abandoned', 'expired']
const CHALLENGE_STATUSES: ChallengeStatus[] = ['joined', 'active', 'completed', 'expired', 'abandoned']

// Rejects with the message when the promise does not settle within ms.
export async function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([promise, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms) })])
  } finally {
    clearTimeout(timer)
  }
}

/** Returns a safe explanation of a failed progress read without exposing account or server details. */
export function progressLoadError(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null
  if (code === 'permission-denied') return 'Access to this progress was denied. Please contact the app administrator.'
  if (code === 'unauthenticated') return 'Your session has expired. Sign in again to see your progress.'
  if (code === 'unavailable' || (error instanceof Error && error.message === 'timeout')) return 'The progress service could not be reached. Check your connection and try again.'
  return 'Your saved progress could not be loaded. Try again shortly.'
}

/**
 * Reads the signed in user's trails, challenge progress, earned badges and shared challenge catalogue from the server.
 * No inputs. Rejects when Firebase is not configured or nobody is signed in.
 * Each collection has its own timeout and validation. Failed sections are marked unavailable,
 * while successful sections remain usable. Empty arrays for unavailable sections are not current data.
 */
export async function loadTrailsProgress(): Promise<TrailsProgress> {
  const uid = auth?.currentUser?.uid
  if (!db || !uid) throw new Error('Sign in to see your trail progress.')
  const owner = ['users', uid] as const
  const [trails, challenges, badges, catalogue] = await Promise.allSettled([
    withTimeout(getDocsFromServer(collection(db, ...owner, 'userTrails')), LOAD_TIMEOUT_MS, 'timeout').then((snapshot) => snapshot.docs.map((d) => {
      const data = d.data()
      if (!TRAIL_STATUSES.includes(data.status) || !Array.isArray(data.completedStopIds) || !data.completedStopIds.every((id: unknown) => typeof id === 'string')) {
        throw new Error('A stored trail record is invalid.')
      }
      return { trailId: d.id, status: data.status, completedStopIds: data.completedStopIds }
    })),
    withTimeout(getDocsFromServer(collection(db, ...owner, 'challengeProgress')), LOAD_TIMEOUT_MS, 'timeout').then((snapshot) => snapshot.docs.map((d) => {
      const data = d.data()
      if (!CHALLENGE_STATUSES.includes(data.status) || !Number.isSafeInteger(data.progress) || data.progress < 0) {
        throw new Error('A stored challenge record is invalid.')
      }
      return { challengeId: d.id, progress: data.progress, status: data.status }
    })),
    withTimeout(getDocsFromServer(collection(db, ...owner, 'badges')), LOAD_TIMEOUT_MS, 'timeout').then((snapshot) => snapshot.docs.map((d) => d.id)),
    withTimeout(getDocsFromServer(collection(db, 'challenges')), LOAD_TIMEOUT_MS, 'timeout').then(snapshot => snapshot.docs.map(d => parseChallenge(d.id, d.data()))),
  ])
  return {
    challengeDefinitions: catalogue.status === 'fulfilled' ? catalogue.value : [],
    trails: trails.status === 'fulfilled' ? trails.value : [],
    challenges: challenges.status === 'fulfilled' ? challenges.value : [],
    badgeIds: badges.status === 'fulfilled' ? badges.value : [],
    unavailable: {
      ...(trails.status === 'rejected' && { trails: progressLoadError(trails.reason) }),
      ...(challenges.status === 'rejected' && { challenges: progressLoadError(challenges.reason) }),
      ...(catalogue.status === 'rejected' && { challenges: progressLoadError(catalogue.reason) }),
      ...(badges.status === 'rejected' && { badges: progressLoadError(badges.reason) }),
    },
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
