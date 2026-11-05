// @vitest-environment happy-dom
// Search screen tests against the in-repo stub data. The map is mocked, because Leaflet
// draws DOM the assertions do not need, and the screen is what these tests cover.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Timestamp } from 'firebase/firestore'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { CentreRecord } from '../src/lib/centreData/models'
import FavouritesStrip from '../src/features/search/FavouritesStrip'
import SearchScreen from '../src/features/search/SearchScreen'
import { resetDeviceLocationSession } from '../src/features/search/locationSession'
import { resetSearchPreferences } from '../src/features/search/searchPreferences'
import type { CentreMapProps } from '../src/features/search/CentreMap'
import { closeCentreDetails } from '../src/features/search/centreDetails/openCentreDetails'

vi.mock('../src/features/search/CentreMap', () => ({
  default: ({ centres, origin, deviceLocation, selectedCentreId }: CentreMapProps) => (
    <div data-testid="map" data-count={String(centres.length)} data-latitude={origin.latitude} data-longitude={origin.longitude} data-device-latitude={deviceLocation?.latitude ?? ''} data-selected={selectedCentreId ?? ''} />
  ),
}))

function grantLocation() {
  Object.defineProperty(navigator, 'permissions', {
    configurable: true,
    value: { query: async () => ({ state: 'granted' }) },
  })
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
  closeCentreDetails()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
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

test('a home search opens matching results with its query intact', async () => {
  render(<SearchScreen initialQuery="Maxwell" />)
  expect((screen.getByLabelText('Search centres') as HTMLInputElement).value).toBe('Maxwell')
  expect(await findRow('Maxwell Food Centre')).toBeTruthy()
  expect(screen.queryByText('Chinatown Complex Market')).toBeNull()
})

test('a favourite card entry opens details once data resolves and stays closed after dismissal', async () => {
  render(<SearchScreen initialSaved initialCentreId="nea_2" />)
  const dialog = await screen.findByRole('dialog', { name: 'Centre details' })
  expect(within(dialog).getByRole('heading', { name: 'Maxwell Food Centre' })).toBeTruthy()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Back to results' }))
  expect(screen.queryByRole('dialog', { name: 'Centre details' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Advanced Search' }))
  expect(screen.queryByRole('dialog', { name: 'Centre details' })).toBeNull()
})

test('the favourites shortcut opens the saved centres panel', async () => {
  render(<SearchScreen initialSaved />)
  expect(await screen.findByRole('heading', { name: 'Favourite Locations' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Favourite Locations' }).getAttribute('aria-expanded')).toBe('true')
})

test('lists the centres within the radius and keeps the map in step', async () => {
  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))

  expect(screen.getByText('Loading hawker centres...')).toBeTruthy()

  await screen.findByText('Maxwell Food Centre')

  expect(screen.getByText('Old Airport Road Food Centre')).toBeTruthy()
  expect(screen.getByText('Tekka Centre')).toBeTruthy()
  // Closed today, so the include closed toggle is off and it is not listed.
  expect(screen.queryByText('Amoy Street Food Centre')).toBeNull()
  // Beyond the default eight kilometre radius.
  expect(screen.queryByText('Chomp Chomp Food Centre')).toBeNull()
  await waitFor(() => expect(screen.getByTestId('map').getAttribute('data-count')).toBe('3'))
})

test('device updates move the user pin and radius origin after a search and stop on unmount', async () => {
  const watchPosition = vi.fn<Geolocation['watchPosition']>(() => 7)
  const clearWatch = vi.fn()
  Object.assign(navigator.geolocation, { watchPosition, clearWatch })
  const view = render(<SearchScreen />)
  await waitFor(() => expect(watchPosition).toHaveBeenCalledTimes(1))
  expect(screen.getByTestId('map').getAttribute('data-device-latitude')).toBe('1.28')
  fireEvent.change(screen.getByLabelText('Search centres'), { target: { value: 'max' } })
  fireEvent.click(await screen.findByRole('option', { name: /Maxwell Food Centre/ }))
  const update = watchPosition.mock.calls[0][0]
  act(() => update({ coords: { latitude: 1.29, longitude: 103.85 } } as GeolocationPosition))
  expect(screen.getByTestId('map').getAttribute('data-device-latitude')).toBe('1.29')
  expect(screen.getByTestId('map').getAttribute('data-latitude')).toBe('1.29')
  view.unmount()
  expect(clearWatch).toHaveBeenCalledWith(7)
})

test('a search term narrows the list and the map together', async () => {
  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))
  await screen.findByText('Maxwell Food Centre')

  fireEvent.change(screen.getByLabelText('Search centres'), { target: { value: 'maxwell' } })

  expect(screen.queryByRole('list', { name: 'Nearby hawker centres' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))
  // The suggestion list also shows the name, so assertions are scoped to the results.
  const results = within(screen.getByRole('list', { name: 'Nearby hawker centres' }))
  expect(results.getByText('Maxwell Food Centre')).toBeTruthy()
  expect(results.queryByText('Tekka Centre')).toBeNull()
  expect(screen.getByTestId('map').getAttribute('data-count')).toBe('1')
})

test('closed availability shows centres closed on the selected date', async () => {
  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))
  await screen.findByText('Maxwell Food Centre')

  fireEvent.click(screen.getByRole('button', { name: 'Advanced Search' }))
  fireEvent.click(screen.getByRole('button', { name: 'Closed' }))

  expect(screen.getByRole('button', { name: 'Closed' }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByTestId('map').getAttribute('data-count')).toBe('1')
})

test('no matches show an explicit message and one radius increase', async () => {
  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))
  await screen.findByText('Maxwell Food Centre')

  fireEvent.change(screen.getByLabelText('Search centres'), { target: { value: 'zzzz' } })

  expect(screen.getByText('No hawker centres match these criteria.')).toBeTruthy()
  expect(screen.getByTestId('map').getAttribute('data-count')).toBe('0')

  fireEvent.click(screen.getByRole('button', { name: /Increase the search radius/ }))

  // The radius grew, so no centre gains a match for the same term, but the control moved
  // one step and the criteria are unchanged.
  expect(screen.getByRole('button', { name: 'Increase the search radius to 16 km' })).toBeTruthy()
})

test('each increase adds one step and keeps the widened radius for the session', async () => {
  const first = render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))
  await screen.findByText('Maxwell Food Centre')

  fireEvent.change(screen.getByLabelText('Search centres'), { target: { value: 'zzzz' } })
  fireEvent.click(screen.getByRole('button', { name: /Increase the search radius/ }))
  fireEvent.click(screen.getByRole('button', { name: /Increase the search radius/ }))

  // Eight, then twelve, then sixteen kilometres, so a second press never falls back a step.
  expect(screen.getByRole('button', { name: 'Increase the search radius to 20 km' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Advanced Search' }))
  const slider = screen.getByRole('slider') as HTMLInputElement
  expect(slider.min).toBe('4')
  expect(slider.step).toBe('4')
  expect((screen.getByLabelText('Search centres') as HTMLInputElement).value).toBe('zzzz')

  // Leaving the tab and returning starts from the radius already chosen.
  first.unmount()
  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))
  await screen.findByText('Maxwell Food Centre')

  fireEvent.change(screen.getByLabelText('Search centres'), { target: { value: 'zzzz' } })

  expect(screen.getByRole('button', { name: 'Increase the search radius to 20 km' })).toBeTruthy()
})

test('typing offers matching centres and choosing one applies it', async () => {
  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))
  await screen.findByText('Maxwell Food Centre')

  const input = screen.getByLabelText('Search centres') as HTMLInputElement
  fireEvent.change(input, { target: { value: 'max' } })

  const option = await screen.findByRole('option', { name: /Maxwell Food Centre/ })
  expect(input.getAttribute('aria-expanded')).toBe('true')

  fireEvent.click(option)

  expect(input.value).toBe('Maxwell Food Centre')
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(screen.getByTestId('map').getAttribute('data-count')).toBe('1')
  expect(screen.getByTestId('map').getAttribute('data-latitude')).toBe('1.28')
})


test('suggestions work with the S570320 fallback location', async () => {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: (_success: unknown, failure: (error: unknown) => void) => {
        failure({ code: 1 })
      },
    },
  })

  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))
  await screen.findByRole('button', { name: 'Suggest Centres' })
  expect(screen.getByTestId('map').getAttribute('data-latitude')).toBe('1.351981448354207')
  expect(screen.getByTestId('map').getAttribute('data-longitude')).toBe('103.8369969651103')

  fireEvent.change(screen.getByLabelText('Search centres'), { target: { value: 'max' } })

  fireEvent.click(await screen.findByRole('option', { name: /Maxwell Food Centre/ }))
  expect(screen.getByTestId('map').getAttribute('data-latitude')).toBe('1.351981448354207')
})

test('a short term offers no suggestions', async () => {
  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))
  await screen.findByText('Maxwell Food Centre')

  fireEvent.change(screen.getByLabelText('Search centres'), { target: { value: 'm' } })

  expect(screen.queryByRole('listbox')).toBeNull()
})

test('arrow keys move through the suggestions and Enter chooses one', async () => {
  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))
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

test('selecting a row focuses its pin and closes the list', async () => {
  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))
  const row = await findRow('Tekka Centre')

  expect(row.getAttribute('aria-current')).toBeNull()
  fireEvent.click(row)

  expect(screen.getByTestId('map').getAttribute('data-selected')).toBe('nea_4')
  expect(screen.queryByRole('list', { name: 'Nearby hawker centres' })).toBeNull()
})

test('opening centre details closes the nearby list', async () => {
  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))
  await findRow('Tekka Centre')
  fireEvent.click(screen.getByRole('button', { name: 'View Details for Tekka Centre' }))

  expect(screen.getByRole('dialog', { name: 'Centre details' })).toBeTruthy()
  expect(screen.queryByRole('list', { name: 'Nearby hawker centres' })).toBeNull()
})

test('the saved centres strip reports an empty set', async () => {
  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: 'Favourite Locations' }))

  expect(await screen.findByText('No locations saved yet.')).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Favourite Locations' })).toBeTruthy()
})

test('favourite entries show View Details while retaining operating status', () => {
  const centre: CentreRecord = {
    id: 'nea_1', name: 'Amoy Street Food Centre', address: null, postalCode: '069111',
    latitude: 1.28, longitude: 103.85, centreType: 'hawker centre',
    stallCount: null, status: null, photoUrl: null,
  }
  const onOpen = vi.fn()
  render(<FavouritesStrip
    favourites={[{ centreId: centre.id, savedAt: Timestamp.now() }]}
    centresById={new Map([[centre.id, centre]])}
    availabilityOf={() => 'open'}
    status="ready"
    onOpen={onOpen}
    onRemove={vi.fn()}
    pendingId={null}
    error={null}
  />)

  const entry = screen.getByRole('button', { name: 'View Details for Amoy Street Food Centre' })
  expect(within(entry).getByText('Open')).toBeTruthy()
  fireEvent.click(within(entry).getByText('View Details'))
  expect(onOpen).toHaveBeenCalledWith(centre.id)
})

test('a denied device location keeps search available', async () => {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: (_success: unknown, failure: (error: unknown) => void) => {
        failure({ code: 1 })
      },
    },
  })

  const view = render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))

  const notice = await screen.findByText(/Device location is unavailable/)
  expect(screen.getByTestId('map').getAttribute('data-device-latitude')).toBe('')
  expect(notice.closest('.search-top-band')).toBeTruthy()
  expect(screen.queryByText(/Searching near/)).toBeNull()
  fireEvent.change(screen.getByLabelText('Search centres'), { target: { value: 'maxwell' } })
  expect(screen.queryByText(/Device location is unavailable/)).toBeNull()
  expect(await screen.findByText('Maxwell Food Centre')).toBeTruthy()

  view.unmount()
  render(<SearchScreen />)
  expect(await screen.findByText(/Device location is unavailable/)).toBeTruthy()
})

test('location permission prompt can be declined without blocking search', async () => {
  Object.defineProperty(navigator, 'permissions', {
    configurable: true,
    value: { query: async () => ({ state: 'prompt' }) },
  })
  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))
  expect(await screen.findByRole('dialog', { name: 'Location access' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
  expect(screen.queryByRole('dialog', { name: 'Location access' })).toBeNull()
  fireEvent.change(screen.getByLabelText('Search centres'), { target: { value: 'maxwell' } })
  expect(await screen.findByRole('option', { name: /Maxwell Food Centre/ })).toBeTruthy()
})

test('recommendation selects a centre on the map', async () => {
  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))
  await screen.findByText('Maxwell Food Centre')
  fireEvent.click(screen.getByRole('button', { name: 'Suggest Centres' }))
  expect(screen.getByTestId('map').getAttribute('data-selected')).not.toBe('')
})

test('opening search surfaces closes the previous surface', async () => {
  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))
  await screen.findByText('Maxwell Food Centre')

  fireEvent.click(screen.getByRole('button', { name: 'Advanced Search' }))
  expect(screen.getByRole('button', { name: 'Advanced Search' }).getAttribute('aria-expanded')).toBe('true')
  expect(screen.queryByRole('list', { name: 'Nearby hawker centres' })).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'Favourite Locations' }))
  expect(screen.getByRole('button', { name: 'Advanced Search' }).getAttribute('aria-expanded')).toBe('false')
  expect(screen.getByRole('button', { name: 'Favourite Locations' }).getAttribute('aria-expanded')).toBe('true')

  fireEvent.change(screen.getByLabelText('Search centres'), { target: { value: 'maxwell' } })
  expect(screen.getByRole('button', { name: 'Favourite Locations' }).getAttribute('aria-expanded')).toBe('false')
  expect(screen.getByRole('listbox')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'Suggest Centres' }))
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(screen.getByRole('button', { name: 'Suggest Centres' }).getAttribute('aria-pressed')).toBe('true')
})

test.each(['granted', 'denied'])('postal searches keep the fixed radius origin with permission %s', async (state) => {
  Object.defineProperty(navigator, 'permissions', {
    configurable: true,
    value: { query: async () => ({ state }) },
  })
  render(<SearchScreen />)
  await waitFor(() => expect(screen.getByTestId('map').getAttribute('data-latitude')).toBe(
    state === 'granted' ? '1.28' : '1.351981448354207',
  ))
  fireEvent.change(screen.getByLabelText('Search centres'), { target: { value: 'S069184' } })
  await waitFor(() => expect(screen.queryByText('Loading hawker centres...')).toBeNull())
  expect(screen.getByTestId('map').getAttribute('data-latitude')).toBe(
    state === 'granted' ? '1.28' : '1.351981448354207',
  )
  expect(screen.getByTestId('map').getAttribute('data-count')).toBe(state === 'granted' ? '1' : '0')
})


test('the fullscreen back control calls Home without changing discovery state', async () => {
  const onBack = vi.fn()
  render(<SearchScreen onBack={onBack} />)
  fireEvent.click(screen.getByRole('button', { name: 'Back to Home' }))
  expect(onBack).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('checkbox', { name: 'Include CDC hawkers and heartland merchants' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Advanced Search' }))
  expect(screen.getByRole('checkbox', { name: 'Include CDC hawkers and heartland merchants' })).toBeTruthy()
})


test('advanced search no longer offers a date input', () => {
  const view = render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: 'Advanced Search' }))
  expect(view.container.querySelector('input[type="date"]')).toBeNull()
  expect(screen.getByRole('slider')).toBeTruthy()
})
