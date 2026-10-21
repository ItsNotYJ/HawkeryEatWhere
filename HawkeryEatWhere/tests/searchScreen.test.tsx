// @vitest-environment happy-dom
// Search screen tests against the in-repo stub data. The map is mocked, because Leaflet
// draws DOM the assertions do not need, and the screen is what these tests cover.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import SearchScreen from '../src/features/search/SearchScreen'
import { resetDeviceLocationSession } from '../src/features/search/locationSession'
import { resetSearchPreferences } from '../src/features/search/searchPreferences'

vi.mock('../src/features/search/CentreMap', () => ({
  default: ({ centres }: { centres: unknown[] }) => (
    <div data-testid="map" data-count={String(centres.length)} />
  ),
}))

function grantLocation() {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: (success: (position: unknown) => void) => {
        success({ coords: { latitude: 1.28, longitude: 103.845 } })
      },
    },
  })
}

beforeEach(() => {
  resetDeviceLocationSession()
  resetSearchPreferences()
  grantLocation()
})

afterEach(() => {
  cleanup()
  resetDeviceLocationSession()
  resetSearchPreferences()
})

// Find the list row button for a centre, ignoring the separate details button.
// Waiting on the list rather than on any button avoids matching the top band early.
async function findRow(name: string): Promise<HTMLElement> {
  return waitFor(() => {
    const row = screen
      .getAllByRole('button')
      .find(
        (button) => button.textContent?.includes(name) && button.textContent?.includes('away'),
      )
    if (!row) throw new Error(`No list row for ${name}`)

    return row
  })
}

test('lists the centres within the radius and keeps the map in step', async () => {
  render(<SearchScreen />)

  expect(screen.getByText('Loading hawker centres...')).toBeTruthy()

  await screen.findByText('Maxwell Food Centre')

  expect(screen.getByText('Old Airport Road Food Centre')).toBeTruthy()
  expect(screen.getByText('Tekka Centre')).toBeTruthy()
  // Closed today, so the include closed toggle is off and it is not listed.
  expect(screen.queryByText('Amoy Street Food Centre')).toBeNull()
  // Beyond the default eight kilometre radius.
  expect(screen.queryByText('Chomp Chomp Food Centre')).toBeNull()
  expect(screen.getByTestId('map').getAttribute('data-count')).toBe('3')
})

test('a search term narrows the list and the map together', async () => {
  render(<SearchScreen />)
  await screen.findByText('Maxwell Food Centre')

  fireEvent.change(screen.getByLabelText('Search centres'), { target: { value: 'maxwell' } })

  // The suggestion list also shows the name, so assertions are scoped to the results.
  const results = within(screen.getByRole('list', { name: 'Nearby hawker centres' }))
  expect(results.getByText('Maxwell Food Centre')).toBeTruthy()
  expect(results.queryByText('Tekka Centre')).toBeNull()
  expect(screen.getByTestId('map').getAttribute('data-count')).toBe('1')
})

test('including closed centres reveals a centre closed on the selected date', async () => {
  render(<SearchScreen />)
  await screen.findByText('Maxwell Food Centre')

  fireEvent.click(screen.getByLabelText('Include centres closed on this date'))

  expect(screen.getByText('Amoy Street Food Centre')).toBeTruthy()
  expect(screen.getByTestId('map').getAttribute('data-count')).toBe('4')
})

test('no matches show an explicit message and one radius increase', async () => {
  render(<SearchScreen />)
  await screen.findByText('Maxwell Food Centre')

  fireEvent.change(screen.getByLabelText('Search centres'), { target: { value: 'zzzz' } })

  expect(screen.getByText('No hawker centres match these criteria.')).toBeTruthy()
  expect(screen.getByTestId('map').getAttribute('data-count')).toBe('0')

  fireEvent.click(screen.getByRole('button', { name: /Increase the search radius/ }))

  // The radius grew, so no centre gains a match for the same term, but the control moved
  // one step and the criteria are unchanged.
  expect(screen.getByRole('button', { name: 'Increase the search radius to 12 km' })).toBeTruthy()
})

test('each increase adds one step and keeps the widened radius for the session', async () => {
  const first = render(<SearchScreen />)
  await screen.findByText('Maxwell Food Centre')

  fireEvent.change(screen.getByLabelText('Search centres'), { target: { value: 'zzzz' } })
  fireEvent.click(screen.getByRole('button', { name: /Increase the search radius/ }))
  fireEvent.click(screen.getByRole('button', { name: /Increase the search radius/ }))

  // Eight, then ten, then twelve kilometres, so a second press never falls back a step.
  expect(screen.getByRole('button', { name: 'Increase the search radius to 14 km' })).toBeTruthy()
  expect((screen.getByLabelText('Search centres') as HTMLInputElement).value).toBe('zzzz')

  // Leaving the tab and returning starts from the radius already chosen.
  first.unmount()
  render(<SearchScreen />)
  await screen.findByText('Maxwell Food Centre')

  fireEvent.change(screen.getByLabelText('Search centres'), { target: { value: 'zzzz' } })

  expect(screen.getByRole('button', { name: 'Increase the search radius to 14 km' })).toBeTruthy()
})

test('typing offers matching centres and choosing one applies it', async () => {
  render(<SearchScreen />)
  await screen.findByText('Maxwell Food Centre')

  const input = screen.getByLabelText('Search centres') as HTMLInputElement
  fireEvent.change(input, { target: { value: 'max' } })

  const option = await screen.findByRole('option', { name: /Maxwell Food Centre/ })
  expect(input.getAttribute('aria-expanded')).toBe('true')

  fireEvent.click(option)

  expect(input.value).toBe('Maxwell Food Centre')
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(screen.getByTestId('map').getAttribute('data-count')).toBe('1')
})


test('suggestions work before a search location is set', async () => {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: (_success: unknown, failure: (error: unknown) => void) => {
        failure({ code: 1 })
      },
    },
  })

  render(<SearchScreen />)
  await screen.findByText('Find a hawker centre near you')

  fireEvent.change(screen.getByLabelText('Search centres'), { target: { value: 'max' } })

  expect(await screen.findByRole('option', { name: /Maxwell Food Centre/ })).toBeTruthy()
})

test('a short term offers no suggestions', async () => {
  render(<SearchScreen />)
  await screen.findByText('Maxwell Food Centre')

  fireEvent.change(screen.getByLabelText('Search centres'), { target: { value: 'm' } })

  expect(screen.queryByRole('listbox')).toBeNull()
})

test('arrow keys move through the suggestions and Enter chooses one', async () => {
  render(<SearchScreen />)
  await screen.findByText('Maxwell Food Centre')

  const input = screen.getByLabelText('Search centres') as HTMLInputElement
  fireEvent.change(input, { target: { value: 'food centre' } })

  await screen.findByRole('listbox')
  fireEvent.keyDown(input, { key: 'ArrowDown' })
  fireEvent.keyDown(input, { key: 'Enter' })

  expect(screen.queryByRole('listbox')).toBeNull()
  // The nearest match wins, which is Maxwell Food Centre in the stub data.
  expect(input.value).toBe('Maxwell Food Centre')
})

test('selecting a row marks it as the current centre', async () => {
  render(<SearchScreen />)
  const row = await findRow('Tekka Centre')

  expect(row.getAttribute('aria-current')).toBeNull()
  fireEvent.click(row)

  expect(row.getAttribute('aria-current')).toBe('true')
})

test('the saved centres strip reports an empty set', async () => {
  render(<SearchScreen />)
  await screen.findByText('Maxwell Food Centre')

  expect(screen.getByText('No centres saved yet.')).toBeTruthy()
})

test('a denied device location offers the manual fallback and uses the entry', async () => {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: (_success: unknown, failure: (error: unknown) => void) => {
        failure({ code: 1 })
      },
    },
  })

  render(<SearchScreen />)

  expect(await screen.findByText(/Device location is unavailable/)).toBeTruthy()
  expect(screen.getByText('Set your search location to begin.')).toBeTruthy()

  fireEvent.change(screen.getByLabelText('Postal code or area'), { target: { value: '390051' } })
  fireEvent.click(screen.getByRole('button', { name: 'Use this location' }))

  expect(await screen.findByText('Old Airport Road Food Centre')).toBeTruthy()
  expect(screen.getByText('Searching near 390051.')).toBeTruthy()
})

test('an unresolvable entry keeps the current search location', async () => {
  render(<SearchScreen />)
  await screen.findByText('Maxwell Food Centre')

  fireEvent.change(screen.getByLabelText('Postal code or area'), { target: { value: 'not a place' } })
  fireEvent.click(screen.getByRole('button', { name: 'Use this location' }))

  expect(screen.getByText(/could not be resolved/)).toBeTruthy()
  expect(screen.getByText('Searching near your device location.')).toBeTruthy()
})
