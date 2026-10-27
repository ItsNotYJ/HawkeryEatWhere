// @vitest-environment happy-dom
// Centre Details Screen tests. Property 10 covers rendering of available fields and the
// omission of absent ones. The example tests cover the actions and the failure paths.
import fc from 'fast-check'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import type {
  CentreRecord,
  ClosurePeriod,
  ClosureRecord,
  DatasetSource,
} from '../src/lib/centreData/models'
import CentreDetailsScreen, {
  type CentreDetailsProps,
} from '../src/features/search/centreDetails/CentreDetailsScreen'

afterEach(cleanup)

test('CDC identifier appears only for fresh GoWhere listings and never for a whole hawker centre', () => {
  const goWhere = { ...source, url: 'https://www.gowhere.gov.sg/cdcvouchers', fetchedAt: new Date().toISOString() }
  const supermarket: CentreRecord = { ...centre, id: 'gw_store', centreType: 'supermarket', source: goWhere }
  const view = render(<CentreDetailsScreen {...props({ centre: supermarket })} />)
  expect(screen.getByAltText('CDC vouchers accepted, listed by GoWhere')).toBeTruthy()
  view.rerender(<CentreDetailsScreen {...props({ centre: { ...supermarket, source: { ...goWhere, fetchedAt: '2000-01-01T00:00:00Z' } } })} />)
  expect(screen.queryByAltText('CDC vouchers accepted, listed by GoWhere')).toBeNull()
  expect(screen.getByText('Current CDC acceptance information is unavailable.')).toBeTruthy()
  view.rerender(<CentreDetailsScreen {...props({ centre: { ...centre, source: goWhere } })} />)
  expect(screen.queryByAltText('CDC vouchers accepted, listed by GoWhere')).toBeNull()
})

const centre: CentreRecord = {
  id: 'nea_1',
  name: 'Amoy Street Food Centre',
  address: '7 Maxwell Road, Singapore 069111',
  postalCode: '069111',
  latitude: 1.2799,
  longitude: 103.8469,
  centreType: 'hawker centre',
  stallCount: 132,
  status: 'Existing',
  photoUrl: null,
}

const source: DatasetSource = {
  datasetId: 'd_test',
  url: 'https://data.gov.sg/datasets/d_test/view',
  lastUpdatedAt: '2026-10-18T00:00:00.000Z',
  fetchedAt: '2026-10-19T00:00:00.000Z',
}

function props(overrides: Partial<CentreDetailsProps> = {}): CentreDetailsProps {
  return {
    centre,
    closure: undefined,
    availability: 'open',
    source,
    selectedDate: '2026-10-19',
    searchLocation: { latitude: 1.28, longitude: 103.84 },
    isFavourite: false,
    favouritePending: false,
    favouriteError: null,
    onBack: vi.fn(),
    onDirections: vi.fn(),
    onToggleFavourite: vi.fn(),
    ...overrides,
  }
}

test('Property 10: the render shows available fields and never fabricates missing ones', () => {
  // Feature: search, Property 10: Centre Details render shows available fields and never fabricates missing ones
  // Validates: Requirements 7.2, 7.3, 7.5, 9.7
  const centreArb: fc.Arbitrary<CentreRecord> = fc.record({
    id: fc.uuid(),
    name: fc.stringMatching(/^[A-Za-z0-9 ]{1,20}$/),
    address: fc.option(fc.stringMatching(/^[A-Za-z0-9 ]{1,30}$/), { nil: null }),
    postalCode: fc.option(fc.stringMatching(/^\d{6}$/), { nil: null }),
    latitude: fc.constant(1.28),
    longitude: fc.constant(103.84),
    centreType: fc.constant('hawker centre' as const),
    stallCount: fc.option(fc.nat(400), { nil: null }),
    status: fc.constant(null),
    photoUrl: fc.option(fc.webUrl(), { nil: null }),
  })

  fc.assert(
    fc.property(centreArb, fc.boolean(), (generated, closed) => {
      cleanup()

      const period: ClosurePeriod = {
        id: 'p1',
        startDate: '2026-10-19',
        endDate: '2026-10-21',
        reason: 'cleaning',
        remarks: null,
      }
      const closure: ClosureRecord = {
        name: generated.name,
        address: 'Address',
        postalCode: generated.postalCode,
        periods: [period],
        hasUnconfirmedDates: false,
      }

      render(
        <CentreDetailsScreen
          {...props({
            centre: generated,
            closure,
            availability: closed ? 'closed' : 'closingSoon',
          })}
        />,
      )

      const text = document.body.textContent ?? ''
      expect(text).toContain(generated.name)
      expect(text).toContain('2026-10-19 to 2026-10-21')
      expect(text).toContain('Cleaning')
      expect(text).toContain(source.fetchedAt.slice(0, 10))

      // An absent optional field is omitted, never replaced by a placeholder.
      if (generated.address) expect(text).toContain(generated.address)
      expect(text.includes('Address')).toBe(Boolean(generated.address))

      expect(text.includes('Stalls')).toBe(generated.stallCount !== null)
      if (generated.stallCount !== null) expect(text).toContain(String(generated.stallCount))

      expect(document.querySelector('img') !== null).toBe(Boolean(generated.photoUrl))
    }),
    { numRuns: 100 },
  )
})

test('the screen offers directions and a favourite toggle', () => {
  const onDirections = vi.fn()
  const onToggleFavourite = vi.fn()

  render(<CentreDetailsScreen {...props({ onDirections, onToggleFavourite })} />)

  fireEvent.click(screen.getByRole('button', { name: 'Directions' }))
  expect(onDirections).toHaveBeenCalledTimes(1)

  const toggle = screen.getByRole('button', { name: 'Save this centre' })
  expect(toggle.getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(toggle)
  expect(onToggleFavourite).toHaveBeenCalledTimes(1)
})

test('a saved centre shows the remove action and a pending write disables it', () => {
  render(<CentreDetailsScreen {...props({ isFavourite: true, favouritePending: true })} />)

  const toggle = screen.getByRole('button', { name: 'Saving...' })
  expect(toggle.getAttribute('aria-pressed')).toBe('true')
  expect((toggle as HTMLButtonElement).disabled).toBe(true)
})

test('the back action returns to the previous screen', () => {
  const onBack = vi.fn()
  render(<CentreDetailsScreen {...props({ onBack })} />)

  fireEvent.click(screen.getByRole('button', { name: 'Back to results' }))
  expect(onBack).toHaveBeenCalledTimes(1)
})

test('a centre with no closure dates omits the closure section and unavailable label', () => {
  render(<CentreDetailsScreen {...props()} />)

  expect(screen.queryByText(/No scheduled closure is recorded/)).toBeNull()
  expect(screen.queryByText(/Closure data unavailable/)).toBeNull()
  expect(screen.queryByRole('heading', { name: 'Scheduled closures' })).toBeNull()
})

test('an unconfirmed period is described without inventing the missing date', () => {
  render(
    <CentreDetailsScreen
      {...props({
        availability: 'unavailable',
        closure: {
          name: centre.name,
          address: '7 Maxwell Road',
          postalCode: '069111',
          periods: [
            { id: 'p1', startDate: '2026-10-19', endDate: null, reason: 'otherWorks', remarks: null },
          ],
          hasUnconfirmedDates: true,
        },
      })}
    />,
  )

  expect(screen.getByText(/end date not confirmed/)).toBeTruthy()
  expect(screen.getByText(/not confirmed every date/)).toBeTruthy()
})

test('a failed favourite write is announced next to the action', () => {
  render(<CentreDetailsScreen {...props({ favouriteError: 'This centre could not be saved.' })} />)

  expect(screen.getByRole('status').textContent).toContain('could not be saved')
})


test('details use icon actions, sentence case and the visit reminder', () => {
  render(<CentreDetailsScreen {...props()} />)
  const back = screen.getByRole('button', { name: 'Back to results' })
  const bookmark = screen.getByRole('button', { name: 'Save this centre' })
  expect(back.textContent?.trim()).toBe('')
  expect(bookmark.textContent?.trim()).toBe('')
  expect(back.querySelector('svg')).toBeTruthy()
  expect(bookmark.querySelector('svg')).toBeTruthy()
  expect(screen.getByText('Hawker centre', { exact: true })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Plan your visit' })).toBeTruthy()
  expect(screen.getByText('Please check your local maps for the most up-to-date opening hours before visiting.')).toBeTruthy()
})

test('missing route coordinates disable directions and retain a copyable address', () => {
  const onDirections = vi.fn()
  render(<CentreDetailsScreen {...props({ centre: { ...centre, latitude: Number.NaN }, onDirections })} />)
  const directions = screen.getByRole('button', { name: 'Directions' }) as HTMLButtonElement
  expect(directions.disabled).toBe(true)
  fireEvent.click(directions)
  expect(onDirections).not.toHaveBeenCalled()
  expect(screen.getByText(centre.address!)).toBeTruthy()
  expect(screen.getByText(/no usable Singapore coordinates/)).toBeTruthy()
})

test('future closures appear even beyond the closing soon window, with stale records identified', () => {
  const closure: ClosureRecord = { name: centre.name, address: '', postalCode: null, hasUnconfirmedDates: false, periods: [{ id: 'future', startDate: '2026-11-20', endDate: '2026-11-21', reason: 'cleaning', remarks: null }] }
  const view = render(<CentreDetailsScreen {...props({ closure })} />)
  expect(screen.getByText(/Upcoming closure: 20 Nov 2026/)).toBeTruthy()
  view.rerender(<CentreDetailsScreen {...props({ closure, availability: 'unavailable' })} />)
  expect(screen.getByText(/Recorded upcoming closure: 20 Nov 2026/).textContent).toContain('check latest dates')
  expect(screen.queryByText(/Closure data unavailable/)).toBeNull()
})
