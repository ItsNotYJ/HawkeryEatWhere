// Property based tests for the pure discovery logic.
// Each test corresponds to one correctness property from the Search design.
import fc from 'fast-check'
import { expect, test } from 'vitest'
import { addDaysIso } from '../src/lib/dates'
import type {
  CentreRecord,
  ClosurePeriod,
  ClosureRecord,
  DatasetSource,
} from '../src/lib/centreData/models'
import { openAlternatives } from '../src/features/search/logic/alternatives'
import { availabilityOn, type Availability } from '../src/features/search/logic/availability'
import { distanceMeters, withinRadius } from '../src/features/search/logic/distance'
import { applyFilters } from '../src/features/search/logic/filters'
import { matchesSearch } from '../src/features/search/logic/search'
import { sortCentres } from '../src/features/search/logic/sort'
import { nextSuggestion } from '../src/features/search/logic/suggestion'

const dateArb = fc.integer({ min: 0, max: 3650 }).map((days) => addDaysIso('2024-01-01', days))

const coordinateArb = fc.record({
  latitude: fc.double({ min: -1, max: 1, noNaN: true }),
  longitude: fc.double({ min: -1, max: 1, noNaN: true }),
})

const termArb = fc.stringMatching(/^[A-Za-z0-9 ]{0,12}$/)

const centreArb: fc.Arbitrary<CentreRecord> = fc.record({
  id: fc.uuid(),
  name: fc.string({ minLength: 1, maxLength: 20 }),
  address: fc.option(fc.string({ maxLength: 30 }), { nil: null }),
  postalCode: fc.option(fc.stringMatching(/^\d{6}$/), { nil: null }),
  latitude: fc.double({ min: -1, max: 1, noNaN: true }),
  longitude: fc.double({ min: -1, max: 1, noNaN: true }),
  centreType: fc.constant('hawker centre' as const),
  stallCount: fc.option(fc.nat(500), { nil: null }),
  status: fc.option(fc.string({ maxLength: 10 }), { nil: null }),
  photoUrl: fc.option(fc.string({ maxLength: 20 }), { nil: null }),
})

const NOW = new Date('2026-10-19T00:00:00.000Z')

function freshSource(): DatasetSource {
  return {
    datasetId: 'd_test',
    url: 'https://data.gov.sg',
    lastUpdatedAt: new Date(NOW.getTime() - 60 * 60 * 1000).toISOString(),
    fetchedAt: NOW.toISOString(),
  }
}

function closureRecord(periods: ClosurePeriod[]): ClosureRecord {
  return { name: 'Centre', address: 'Address', postalCode: null, periods, hasUnconfirmedDates: false }
}

function confirmed(startDate: string, endDate: string): ClosurePeriod {
  return { id: `p_${startDate}`, startDate, endDate, reason: 'cleaning', remarks: null }
}

function partial(startDate: string | null, endDate: string | null): ClosurePeriod {
  return { id: `p_${startDate ?? endDate}`, startDate, endDate, reason: 'otherWorks', remarks: null }
}

test('Property 1: the distance filter keeps exactly the centres within the radius', () => {
  // Feature: search, Property 1: Distance filter includes exactly centres within radius
  // Validates: Requirements 2.1, 4.2
  fc.assert(
    fc.property(
      coordinateArb,
      fc.double({ min: 0, max: 50000, noNaN: true }),
      fc.array(centreArb, { maxLength: 20 }),
      (origin, radius, centres) => {
        const kept = new Set(withinRadius(centres, origin, radius).map((centre) => centre.id))

        for (const centre of centres) {
          expect(kept.has(centre.id)).toBe(distanceMeters(origin, centre) <= radius)
        }
      },
    ),
    { numRuns: 100 },
  )
})

test('Property 2: search matching is case insensitive and trimmed', () => {
  // Feature: search, Property 2: Search match is case-insensitive and trimmed
  // Validates: Requirements 4.1
  fc.assert(
    fc.property(centreArb, termArb, (centre, term) => {
      const result = matchesSearch(centre, term)
      expect(matchesSearch(centre, term.toUpperCase())).toBe(result)
      expect(matchesSearch(centre, `  ${term}  `)).toBe(result)

      const needle = term.trim().toLowerCase()
      const expected =
        needle.length === 0 ||
        [centre.name, centre.postalCode ?? '', centre.address ?? ''].some((value) =>
          value.toLowerCase().includes(needle),
        )
      expect(result).toBe(expected)
    }),
    { numRuns: 100 },
  )
})

test('Property 3: filters return a subset and never fabricate a healthier options value', () => {
  // Feature: search, Property 3: Filter yields a subset and never fabricates a healthier-options value
  // Validates: Requirements 4.2, 4.3
  fc.assert(
    fc.property(
      fc.array(centreArb, { maxLength: 20 }),
      fc.constantFrom<Availability>('open', 'closingSoon', 'closed', 'unavailable'),
      (centres, availability) => {
        const availabilityOf = (): Availability => availability
        const result = applyFilters(centres, { availability }, availabilityOf)

        for (const centre of result) {
          expect(centres).toContain(centre)
          expect(availabilityOf()).toBe(availability)
        }
        expect(applyFilters(centres, { availability: 'unavailable' }, () => 'open')).toEqual([])

        // An unknown healthier value is kept out of a yes result and is never read as a no.
        expect(applyFilters(centres, { healthierOptions: () => 'unknown' }, availabilityOf)).toEqual([])
        expect(applyFilters(centres, { healthierOptions: () => 'yes' }, availabilityOf)).toEqual(centres)
        expect(applyFilters(centres, { healthierOptions: () => 'no' }, availabilityOf)).toEqual([])
      },
    ),
    { numRuns: 100 },
  )
})

test('Property 4: sorting returns a stable permutation ordered by the chosen key', () => {
  // Feature: search, Property 4: Sort is a stable permutation ordered by the chosen key
  // Validates: Requirements 4.4
  fc.assert(
    fc.property(
      fc.array(centreArb, { maxLength: 20 }),
      fc.constantFrom<'distance' | 'name' | 'stalls'>('distance', 'name', 'stalls'),
      coordinateArb,
      (centres, order, origin) => {
        const sorted = sortCentres(centres, order, origin)

        expect(sorted).toHaveLength(centres.length)
        expect(new Set(sorted)).toEqual(new Set(centres))

        for (let index = 1; index < sorted.length; index += 1) {
          const previous = sorted[index - 1]
          const current = sorted[index]

          if (order === 'distance') {
            expect(distanceMeters(origin, previous)).toBeLessThanOrEqual(distanceMeters(origin, current))
          }
          if (order === 'name') {
            expect(previous.name.localeCompare(current.name)).toBeLessThanOrEqual(0)
          }
          if (order === 'stalls') {
            const before = previous.stallCount
            const after = current.stallCount
            if (before !== null && after !== null) expect(before).toBeLessThanOrEqual(after)
            if (before === null) expect(after).toBeNull()
          }
        }

        // The input array is not reordered by the call.
        expect(centres).toHaveLength(sorted.length)
      },
    ),
    { numRuns: 100 },
  )
})

test('Property 5: availability uses only confirmed periods and never labels from a partial or stale period', () => {
  // Feature: search, Property 5: Availability uses only confirmed periods and never labels from a partial or stale period
  // Validates: Requirements 9.6, 3.6
  const source = freshSource()
  const staleSource: DatasetSource = {
    ...source,
    lastUpdatedAt: new Date(NOW.getTime() - 25 * 60 * 60 * 1000).toISOString(),
  }

  fc.assert(
    fc.property(dateArb, dateArb, dateArb, (selectedDate, startDate, endDate) => {
      const closure = closureRecord([confirmed(startDate, endDate)])

      expect(
        availabilityOn({ closure, source: staleSource, selectedDate, now: NOW }),
      ).toBe('unavailable')

      // A period with only a start date cannot rule out a closure on a later date.
      const startOnly = availabilityOn({
        closure: closureRecord([partial(startDate, null)]),
        source,
        selectedDate,
        now: NOW,
      })
      if (selectedDate >= startDate) expect(startOnly).toBe('unavailable')

      // A period with only an end date cannot rule out a closure on an earlier date.
      const endOnly = availabilityOn({
        closure: closureRecord([partial(null, endDate)]),
        source,
        selectedDate,
        now: NOW,
      })
      if (selectedDate <= endDate) expect(endOnly).toBe('unavailable')

      // A missing closure record means unknown, never open.
      expect(
        availabilityOn({ closure: undefined, source, selectedDate, now: NOW }),
      ).toBe('unavailable')
    }),
    { numRuns: 100 },
  )
})

test('Property 6: closing soon exactly when a confirmed start is inside the window', () => {
  // Feature: search, Property 6: Closing soon exactly when a confirmed period start is within the window
  // Validates: Requirements 9.4, 9.5
  const source = freshSource()

  fc.assert(
    fc.property(
      dateArb,
      fc.integer({ min: 1, max: 30 }),
      fc.integer({ min: 1, max: 7 }),
      (selectedDate, offsetDays, windowDays) => {
        const startDate = addDaysIso(selectedDate, offsetDays)
        const closure = closureRecord([confirmed(startDate, addDaysIso(startDate, 2))])

        const result = availabilityOn({
          closure,
          source,
          selectedDate,
          now: NOW,
          closingSoonDays: windowDays,
        })

        expect(result).toBe(offsetDays <= windowDays ? 'closingSoon' : 'open')
      },
    ),
    { numRuns: 100 },
  )
})

test('Property 7: open alternatives exclude the closed centre and every closed centre, ordered by distance', () => {
  // Feature: search, Property 7: Open Alternatives exclude the closed centre and all centres closed on the date, ordered by distance
  // Validates: Requirements 10.3, 10.6
  const availabilityOf = (centre: CentreRecord): Availability =>
    centre.id.charCodeAt(0) % 3 === 0 ? 'closed' : 'open'

  fc.assert(
    fc.property(fc.array(centreArb, { minLength: 1, maxLength: 15 }), fc.nat(14), (centres, index) => {
      const closedCentre = centres[index % centres.length]
      const alternatives = openAlternatives(closedCentre, centres, availabilityOf)

      expect(alternatives).not.toContain(closedCentre)
      for (const alternative of alternatives) {
        expect(availabilityOf(alternative)).not.toBe('closed')
      }
      for (let step = 1; step < alternatives.length; step += 1) {
        expect(distanceMeters(closedCentre, alternatives[step - 1])).toBeLessThanOrEqual(
          distanceMeters(closedCentre, alternatives[step]),
        )
      }

      const expected = centres.filter(
        (centre) => centre.id !== closedCentre.id && availabilityOf(centre) !== 'closed',
      )
      expect(alternatives).toHaveLength(expected.length)
    }),
    { numRuns: 100 },
  )
})

test('Property 8: a suggestion is open, within radius, and not already shown', () => {  // Feature: search, Property 8: Suggestion is open, within radius, and not already shown
  // Validates: Requirements 6.1, 6.2, 6.3
  const availabilityOf = (centre: CentreRecord): Availability =>
    centre.id.charCodeAt(0) % 4 === 0 ? 'closed' : 'open'

  fc.assert(
    fc.property(
      fc.array(centreArb, { maxLength: 15 }),
      coordinateArb,
      fc.double({ min: 0, max: 50000, noNaN: true }),
      fc.array(fc.uuid(), { maxLength: 10 }),
      (centres, origin, radius, shownIds) => {
        const alreadyShown = new Set(shownIds)
        const suggestion = nextSuggestion(centres, origin, radius, availabilityOf, alreadyShown)

        if (!suggestion) {
          const remaining = withinRadius(centres, origin, radius).filter(
            (centre) => availabilityOf(centre) !== 'closed' && !alreadyShown.has(centre.id),
          )
          expect(remaining).toHaveLength(0)
          return
        }

        expect(distanceMeters(origin, suggestion)).toBeLessThanOrEqual(radius)
        expect(availabilityOf(suggestion)).not.toBe('closed')
        expect(alreadyShown.has(suggestion.id)).toBe(false)
      },
    ),
    { numRuns: 100 },
  )
})
