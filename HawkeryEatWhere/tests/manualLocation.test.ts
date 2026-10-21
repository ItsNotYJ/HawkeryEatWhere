// Manual search location resolution. There is no geocoder, so an entry resolves only
// against the fetched centre records. These tests pin the accepted forms and the failure
// reasons the screen reports.
import { expect, test } from 'vitest'
import type { CentreRecord } from '../src/lib/centreData/models'
import { resolveManualLocation } from '../src/features/search/manualLocation'

function centre(id: string, name: string, postalCode: string | null, latitude: number, longitude: number, address: string | null = null): CentreRecord {
  return {
    id,
    name,
    address,
    postalCode,
    latitude,
    longitude,
    centreType: 'hawker centre',
    stallCount: null,
    status: null,
    photoUrl: null,
  }
}

const centres = [
  centre('nea_1', 'Amoy Street Food Centre', '069111', 1.2799, 103.8469, '7 Amoy Street'),
  centre('nea_2', 'Maxwell Food Centre', '069184', 1.2803, 103.8449, '1 Kadayanallur Street'),
  centre('nea_3', 'Old Airport Road Food Centre', '390051', 1.3082, 103.8858, '51 Old Airport Road'),
]

test('a six digit postal code of one centre resolves to that centre', () => {
  const result = resolveManualLocation('390051', centres)

  expect(result).toEqual({
    ok: true,
    location: { latitude: 1.3082, longitude: 103.8858 },
    matches: 1,
  })
})

test('a numeric entry that is not six digits is a format error', () => {
  expect(resolveManualLocation('39005', centres)).toEqual({ ok: false, reason: 'invalid_postal' })
})

test('a postal code with no centre is reported as not found', () => {
  // 636957 is a valid Singapore postal code with no hawker centre in this set.
  expect(resolveManualLocation('636957', centres)).toEqual({ ok: false, reason: 'not_found' })
})

test('an area name matches a centre name case insensitively', () => {
  const result = resolveManualLocation('maxwell', centres)

  expect(result).toEqual({
    ok: true,
    location: { latitude: 1.2803, longitude: 103.8449 },
    matches: 1,
  })
})

test('an area name matches an address when no name matches', () => {
  const result = resolveManualLocation('Old Airport Road', centres)

  expect(result.ok).toBe(true)
  expect(result).toMatchObject({ matches: 1 })
})

test('several matches resolve to their centre point and report the count', () => {
  const result = resolveManualLocation('Food Centre', centres)

  expect(result.ok).toBe(true)
  if (!result.ok) return
  expect(result.matches).toBe(3)
  expect(result.location.latitude).toBeCloseTo((1.2799 + 1.2803 + 1.3082) / 3, 6)
  expect(result.location.longitude).toBeCloseTo((103.8469 + 103.8449 + 103.8858) / 3, 6)
})

test('an empty entry and an unknown area are both unresolved', () => {
  expect(resolveManualLocation('   ', centres)).toEqual({ ok: false, reason: 'not_found' })
  expect(resolveManualLocation('somewhere else', centres)).toEqual({ ok: false, reason: 'not_found' })
})
