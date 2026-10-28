import { describe, expect, test } from 'vitest'
import { CHALLENGES } from '../src/features/trails/challengeSeed'
import { evaluateChallenge } from '../src/features/trails/evaluateChallenge'
import { filterTrails } from '../src/features/trails/filterTrails'
import { reconcileTrail } from '../src/features/trails/reconcileTrail'
import { resolvePurchaseStop } from '../src/features/trails/resolvePurchaseStop'
import { lapsedStreakCount, STREAK_WINDOW_MS, streakTransition } from '../src/features/trails/streakTransition'
import { TRAILS } from '../src/features/trails/trailSeed'
import { withinRadius } from '../src/features/trails/withinRadius'

describe('Trail and challenge rules', () => {
  test('trail filters combine and ignore empty selections', () => {
    expect(filterTrails(TRAILS, { theme: 'Classic dishes' }).map((trail) => trail.id)).toEqual(['trail-classics'])
    expect(filterTrails(TRAILS, { area: 'Central', difficulty: 'Hard' })).toEqual([])
    expect(filterTrails(TRAILS, { theme: '' })).toEqual(TRAILS)
  })

  test('check-in radius includes its boundary and rejects invalid coordinates', () => {
    const centre = { latitude: 1.3, longitude: 103.8 }
    expect(withinRadius(centre, centre, 0)).toBe(true)
    expect(withinRadius({ latitude: Number.NaN, longitude: 103.8 }, centre, 500)).toBe(false)
    expect(withinRadius(centre, centre, -1)).toBe(false)
  })

  test('challenge and trail completion boundaries are deterministic', () => {
    const challenge = CHALLENGES[0]
    expect(evaluateChallenge(challenge.criteria.target, challenge.criteria.target, challenge.expiryMs, challenge.expiryMs))
      .toEqual({ completed: true, expired: false })
    expect(reconcileTrail(['one'], ['one'], 100, 100, 101)).toEqual({ complete: true, expired: false })
    expect(reconcileTrail(['one'], [], null, 100, 101)).toEqual({ complete: false, expired: true })
  })

  test('a purchase resolves only an unfinished qualifying stop at its centre', () => {
    const trail = TRAILS[0]
    const state = { trailId: trail.id, stops: trail.stops, completedStopIds: [] }
    expect(resolvePurchaseStop(state, 'Maxwell Food Centre')).toEqual({ trailId: trail.id, stopId: 'stop-2' })
    expect(resolvePurchaseStop({ ...state, completedStopIds: ['stop-2'] }, 'Maxwell Food Centre')).toBeNull()
    expect(resolvePurchaseStop(state, 'Chinatown Complex')).toBeNull()
    expect(resolvePurchaseStop(null, 'Maxwell Food Centre')).toBeNull()
  })

  test('dining streak continues inside the window and lapses after it', () => {
    const current = 5_000
    expect(streakTransition(current, current + STREAK_WINDOW_MS, 2, STREAK_WINDOW_MS)).toBe(3)
    expect(streakTransition(current, current + STREAK_WINDOW_MS + 1, 2, STREAK_WINDOW_MS)).toBe(1)
    expect(lapsedStreakCount(current, current + STREAK_WINDOW_MS, 2, STREAK_WINDOW_MS)).toBe(2)
    expect(lapsedStreakCount(current, current + STREAK_WINDOW_MS + 1, 2, STREAK_WINDOW_MS)).toBe(0)
  })
})
