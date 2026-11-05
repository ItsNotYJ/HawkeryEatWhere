import { describe, expect, test } from 'vitest'
import { CHALLENGES } from '../src/features/trails/challengeSeed'
import { evaluateChallenge } from '../src/features/trails/evaluateChallenge'
import { filterTrails, sortTrailsByLocation } from '../src/features/trails/filterTrails'
import { reconcileTrail } from '../src/features/trails/reconcileTrail'
import { resolvePurchaseStop } from '../src/features/trails/resolvePurchaseStop'
import { lapsedStreakCount, STREAK_WINDOW_MS, streakTransition } from '../src/features/trails/streakTransition'
import { TRAILS, TRAIL_REGIONS } from '../src/features/trails/trailSeed'
import { trailStopPoints, trailTotalPoints } from '../src/features/trails/trailRewards'
import { withinRadius } from '../src/features/trails/withinRadius'

describe('Trail and challenge rules', () => {
  test('trail filters combine and ignore empty selections', () => {
    expect(filterTrails(TRAILS, { theme: 'Classic dishes' }).map((trail) => trail.id)).toEqual(['trail-classics'])
    expect(filterTrails(TRAILS, { area: 'West', theme: 'Sweet treats' })).toEqual([])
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


test('the catalogue covers every requested region with varied difficulties and one to five valid stops', () => {
  expect(new Set(TRAILS.map(t => t.id)).size).toBe(TRAILS.length)
  for (const region of TRAIL_REGIONS) {
    const trails = TRAILS.filter(t => t.area === region)
    expect(trails.length).toBeGreaterThanOrEqual(2)
    expect(new Set(trails.map(t => t.difficulty)).size).toBeGreaterThanOrEqual(2)
  }
  for (const trail of TRAILS) {
    expect(trail.stops.length).toBeGreaterThanOrEqual(1)
    expect(trail.stops.length).toBeLessThanOrEqual(5)
    expect(new Set(trail.stops.map(s => s.centreId)).size).toBe(trail.stops.length)
    expect(trail.validityEndMs).toBeGreaterThan(trail.validityStartMs)
    for (const stop of trail.stops) {
      expect(stop.location.name).toBeTruthy()
      expect(stop.location.latitude).toBeGreaterThan(1)
      expect(stop.location.latitude).toBeLessThan(1.6)
      expect(stop.location.longitude).toBeGreaterThan(103.5)
      expect(stop.location.longitude).toBeLessThan(104.5)
    }
    if (trail.reward.kind === 'points') expect(trail.reward.points).toBe(trailTotalPoints(trail))
  }
  const now = Date.parse('2026-10-28T12:00:00+08:00')
  expect(TRAILS.filter(t => t.validityEndMs < now).length).toBeGreaterThanOrEqual(2)
  expect(new Set(TRAILS.map(t => t.validityEndMs)).size).toBeGreaterThan(5)
})

test('point awards grow with difficulty and distance, with no travel bonus for the first stop', () => {
  const original = TRAILS[0]
  const easy = trailStopPoints({ ...original, difficulty: 'Easy' }, 'stop-1')
  const moderate = trailStopPoints({ ...original, difficulty: 'Moderate' }, 'stop-1')
  const hard = trailStopPoints({ ...original, difficulty: 'Hard' }, 'stop-1')
  expect(easy).toBe(10)
  expect(moderate).toBe(20)
  expect(hard).toBe(30)
  const near = { ...original, stops: original.stops.map(s => ({ ...s, location: original.stops[0].location })) }
  expect(trailStopPoints(original, 'stop-2')).toBeGreaterThan(trailStopPoints(near, 'stop-2'))
  expect(trailStopPoints(original, 'missing')).toBe(0)
})

test('sorting uses first stops, preserves ties and default order, and never mutates the catalogue', () => {
  const copy = [...TRAILS]
  const now = Date.parse('2026-10-28T12:00:00+08:00')
  const expected = [...TRAILS.filter(t => t.validityEndMs >= now), ...TRAILS.filter(t => t.validityEndMs < now)]
  expect(sortTrailsByLocation(TRAILS, null, now)).toEqual(expected)
  expect(sortTrailsByLocation(TRAILS, { latitude: NaN, longitude: 103.8 }, now)).toEqual(expected)
  const mock = TRAILS.find(t => t.demo)!
  expect(sortTrailsByLocation(TRAILS, mock.stops[0].location)[0]).toBe(mock)
  const tied = [{ ...mock, id: 'one' }, { ...mock, id: 'two' }]
  expect(sortTrailsByLocation(tied, mock.stops[0].location)).toEqual(tied)
  expect(TRAILS).toEqual(copy)
})


test('expired trails stay last even when their first stop is nearest', () => {
  const now = Date.parse('2026-10-28T12:00:00+08:00')
  const expired = TRAILS.find(trail => trail.id === 'trail-summer-sampler')!
  const ordered = sortTrailsByLocation(TRAILS, expired.stops[0].location, now)
  const firstExpired = ordered.findIndex(trail => now > trail.validityEndMs)
  expect(firstExpired).toBe(ordered.length - 2)
  expect(ordered.slice(firstExpired).every(trail => now > trail.validityEndMs)).toBe(true)
  expect(ordered[firstExpired]).toBe(expired)
})


test('dining days count once per Singapore date and require activity within the continuation window', () => {
  const morning = Date.parse('2026-11-01T10:00:00+08:00')
  expect(streakTransition(morning, morning + 1000, 1, STREAK_WINDOW_MS)).toBe(1)
  const beforeMidnight = Date.parse('2026-11-01T23:59:00+08:00')
  expect(streakTransition(beforeMidnight, beforeMidnight + 120000, 1, STREAK_WINDOW_MS)).toBe(2)
  let count = 0
  let previous: number | null = null
  for (let day = 0; day < 30; day++) {
    const now = morning + day * STREAK_WINDOW_MS
    count = streakTransition(previous, now, count, STREAK_WINDOW_MS)
    expect(streakTransition(now, now + 1000, count, STREAK_WINDOW_MS)).toBe(count)
    previous = now
  }
  expect(count).toBe(30)
  expect(streakTransition(previous, previous! + STREAK_WINDOW_MS + 1, count, STREAK_WINDOW_MS)).toBe(1)
})
