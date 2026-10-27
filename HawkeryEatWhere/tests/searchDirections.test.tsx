// @vitest-environment happy-dom
// In app directions and the closed centre warning. External services are stubbed.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { CentreRecord } from '../src/lib/centreData/models'
import CentreDetailsScreen from '../src/features/search/centreDetails/CentreDetailsScreen'
import ClosedCentreWarning from '../src/features/search/ClosedCentreWarning'
import { getDirections } from '../src/features/search/directions'
import DirectionsOverlay from '../src/features/search/DirectionsOverlay'
import { lookupPostalCode } from '../src/features/search/postalLookup'
import { resetDeviceLocationSession } from '../src/features/search/locationSession'
import SearchScreen from '../src/features/search/SearchScreen'

vi.mock('../src/features/search/directions', () => ({ getDirections: vi.fn() }))
vi.mock('../src/features/search/postalLookup', () => ({ lookupPostalCode: vi.fn() }))
vi.mock('../src/features/search/RouteMap', () => ({ default: ({ route, expanded, onExpand, onCollapse }: { route: unknown; expanded: boolean; onExpand: () => void; onCollapse: () => void }) => <div data-testid="route-map">
  {route ? <button type="button" aria-label={expanded ? 'Back to directions' : 'Enlarge route map'} onClick={expanded ? onCollapse : onExpand} /> : null}
</div> }))

vi.mock('../src/features/search/CentreMap', () => ({
  default: () => <div data-testid="map" />,
}))

const centre: CentreRecord = {
  id: 'nea_1',
  name: 'Amoy Street Food Centre',
  address: '7 Maxwell Road, Singapore 069111',
  postalCode: '069111',
  latitude: 1.2799,
  longitude: 103.8469,
  centreType: 'hawker centre',
  stallCount: 132,
  status: null,
  photoUrl: null,
}

let openSpy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  resetDeviceLocationSession()
  vi.mocked(getDirections).mockReset()
  vi.mocked(lookupPostalCode).mockReset()
  Object.defineProperty(navigator, 'permissions', {
    configurable: true,
    value: { query: async () => ({ state: 'granted' }) },
  })
  openSpy = vi.spyOn(window, 'open').mockReturnValue({} as Window)
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: (success: (position: unknown) => void) => {
        success({ coords: { latitude: 1.28, longitude: 103.845 } })
      },
    },
  })
})

afterEach(() => {
  cleanup()
  resetDeviceLocationSession()
  openSpy.mockRestore()
})

test('details requests directions and keeps the address available to the user', async () => {
  const onDirections = vi.fn()

  render(
    <CentreDetailsScreen
      centre={centre}
      closure={undefined}
      availability="open"
      source={{ datasetId: 'd', url: 'https://data.gov.sg', lastUpdatedAt: '2026-10-19T00:00:00.000Z', fetchedAt: '2026-10-19T00:00:00.000Z' }}
      selectedDate="2026-10-19"
      searchLocation={null}
      isFavourite={false}
      favouritePending={false}
      favouriteError={null}
      onBack={vi.fn()}
      onDirections={onDirections}
      onToggleFavourite={vi.fn()}
    />,
  )

  fireEvent.click(screen.getByRole('button', { name: 'Directions' }))
  expect(onDirections).toHaveBeenCalledTimes(1)

  // The address is rendered for exactly this case, so it can be copied elsewhere.
  expect(screen.getByText(centre.address as string)).toBeTruthy()
})

test('the warning names the centre, lists open alternatives, and allows continue or cancel', () => {
  const onContinue = vi.fn()
  const onCancel = vi.fn()
  const onSelectAlternative = vi.fn()
  const alternative: CentreRecord = { ...centre, id: 'nea_2', name: 'Maxwell Food Centre' }

  render(
    <ClosedCentreWarning
      centre={centre}
      selectedDate="2026-10-19"
      alternatives={[alternative]}
      availabilityOf={() => 'open'}
      onContinue={onContinue}
      onSelectAlternative={onSelectAlternative}
      onCancel={onCancel}
    />,
  )

  expect(screen.getByRole('dialog', { name: /Amoy Street Food Centre is closed on 2026-10-19/ })).toBeTruthy()
  expect(screen.getByText(/Maxwell Food Centre/)).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: /Maxwell Food Centre/ }))
  expect(onSelectAlternative).toHaveBeenCalledWith(alternative)

  fireEvent.click(screen.getByRole('button', { name: 'Continue to directions anyway' }))
  expect(onContinue).toHaveBeenCalledTimes(1)

  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(onCancel).toHaveBeenCalledTimes(1)
})

test('the warning states when no open alternative exists in the radius', () => {
  render(
    <ClosedCentreWarning
      centre={centre}
      selectedDate="2026-10-19"
      alternatives={[]}
      availabilityOf={() => 'open'}
      onContinue={vi.fn()}
      onSelectAlternative={vi.fn()}
      onCancel={vi.fn()}
    />,
  )

  expect(
    screen.getByText(/No open alternative is available within the current search radius/),
  ).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Continue to directions anyway' })).toBeTruthy()
})

test('directions to a closed centre warn before opening the in app planner', async () => {
  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))
  await screen.findByText('Maxwell Food Centre')

  fireEvent.click(screen.getByRole('button', { name: 'Advanced Search' }))
  fireEvent.click(screen.getByRole('button', { name: 'Closed' }))
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))
  await screen.findByText('Amoy Street Food Centre')

  const buttons = await screen.findAllByRole('button')
  const details = buttons.find(
    (button) => button.textContent === 'View Details for Amoy Street Food Centre',
  )
  if (!details) throw new Error('details action missing')

  fireEvent.click(details)
  fireEvent.click(screen.getByRole('button', { name: 'Directions' }))

  expect(screen.getByRole('dialog', { name: /is closed on/ })).toBeTruthy()
  expect(openSpy).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: 'Continue to directions anyway' }))

  expect(screen.getByRole('dialog', { name: 'Amoy Street Food Centre' })).toBeTruthy()
  expect(openSpy).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Back to location' }))
  expect(screen.getByRole('button', { name: 'Directions' })).toBeTruthy()
})

const route = { points: [[1.28, 103.845], [1.2799, 103.8469]] as [number, number][], distance: 1200, duration: 800,
  steps: [{ instruction: 'Head east on Maxwell Road', distance: 1200, location: { latitude: 1.28, longitude: 103.845 } }] }

test('routes to a supermarket use explicit postal origin and display estimates and steps', async () => {
  vi.mocked(lookupPostalCode).mockResolvedValue({ latitude: 1.3, longitude: 103.8 })
  vi.mocked(getDirections).mockResolvedValue(route)
  render(<DirectionsOverlay onDeviceLocation={vi.fn()} destination={{ ...centre, centreType: 'supermarket' }} deviceLocation={null} onClose={vi.fn()} />)
  expect(getDirections).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Starting point'), { target: { value: '570320' } })
  fireEvent.click(screen.getByRole('button', { name: 'Cycle' }))
  fireEvent.click(screen.getByRole('button', { name: 'Get directions' }))
  await screen.findByText('Head east on Maxwell Road')
  expect(getDirections).toHaveBeenCalledWith({ start: { latitude: 1.3, longitude: 103.8 }, end: { latitude: centre.latitude, longitude: centre.longitude }, mode: 'cycle' })
  expect(screen.getByText('14 min')).toBeTruthy()
  expect(screen.getByText('1.2 km · Cycle')).toBeTruthy()
  expect(openSpy).not.toHaveBeenCalled()
})

test('route failure keeps the destination and offers retry', async () => {
  vi.mocked(getDirections).mockRejectedValueOnce(new Error('OneMap is busy.')).mockResolvedValueOnce(route)
  render(<DirectionsOverlay onDeviceLocation={vi.fn()} destination={centre} deviceLocation={{ latitude: 1.3, longitude: 103.8 }} onClose={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Get directions' }))
  expect((await screen.findByRole('alert')).textContent).toContain('OneMap is busy.')
  expect(screen.getByText(centre.address!)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await screen.findByText('Head east on Maxwell Road')
})

test('missing location never silently uses the discovery default and invalid postal codes do not request routes', async () => {
  render(<DirectionsOverlay onDeviceLocation={vi.fn()} destination={centre} deviceLocation={null} onClose={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Get directions' }))
  expect((await screen.findByRole('alert')).textContent).toContain('six digit')
  expect(getDirections).not.toHaveBeenCalled()
  expect(lookupPostalCode).not.toHaveBeenCalled()
})

test('changing travel mode discards a late route response', async () => {
  let finish!: (value: typeof route) => void
  vi.mocked(getDirections).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
  render(<DirectionsOverlay onDeviceLocation={vi.fn()} destination={centre} deviceLocation={{ latitude: 1.3, longitude: 103.8 }} onClose={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Get directions' }))
  fireEvent.click(screen.getByRole('button', { name: 'Drive' }))
  const { act } = await import('@testing-library/react')
  await act(async () => { finish(route) })
  expect(screen.queryByText('Head east on Maxwell Road')).toBeNull()
  expect(screen.getByRole('button', { name: 'Drive' }).getAttribute('aria-pressed')).toBe('true')
})

test('denied location offers postal fallback and Escape returns to the location', async () => {
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: (_success: unknown, failure: () => void) => failure() } })
  const close = vi.fn()
  render(<DirectionsOverlay onDeviceLocation={vi.fn()} destination={centre} deviceLocation={null} onClose={close} />)
  fireEvent.click(screen.getByRole('button', { name: 'Use my location' }))
  expect((await screen.findByRole('alert')).textContent).toContain('Enter your starting postal code instead')
  expect(screen.getByLabelText('Starting point')).toBeTruthy()
  expect(getDirections).not.toHaveBeenCalled()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(close).toHaveBeenCalledOnce()
})


test('planner has a prefilled editable start and a fixed destination input', async () => {
  vi.mocked(lookupPostalCode).mockResolvedValue({ latitude: 1.32, longitude: 103.85 })
  vi.mocked(getDirections).mockResolvedValue(route)
  render(<DirectionsOverlay onDeviceLocation={vi.fn()} destination={centre} deviceLocation={{ latitude: 1.3, longitude: 103.8 }} onClose={vi.fn()} />)
  const start = screen.getByLabelText('Starting point') as HTMLInputElement
  const destination = screen.getByLabelText('Destination') as HTMLInputElement
  expect(start.value).toBe('Your current location')
  expect(start.readOnly).toBe(false)
  expect(destination.value).toBe(centre.name)
  expect(destination.readOnly).toBe(true)
  fireEvent.change(start, { target: { value: '570320' } })
  expect(start.value).toBe('570320')
  fireEvent.click(screen.getByRole('button', { name: 'Get directions' }))
  await screen.findByText('Head east on Maxwell Road')
  expect(getDirections).toHaveBeenCalledWith(expect.objectContaining({ start: { latitude: 1.32, longitude: 103.85 } }))
  expect(screen.queryByRole('button', { name: /More details|More map/ })).toBeNull()
})

test('sheet handle toggles the complete planner with keyboard accessible controls', () => {
  render(<DirectionsOverlay onDeviceLocation={vi.fn()} destination={centre} deviceLocation={null} onClose={vi.fn()} />)
  expect((screen.getByLabelText('Starting point') as HTMLInputElement).value).toBe('')
  fireEvent.click(screen.getByRole('button', { name: 'Hide journey planner' }))
  expect(screen.queryByRole('textbox', { name: 'Starting point' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Show journey planner' }).getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(screen.getByRole('button', { name: 'Show journey planner' }))
  expect(screen.getByRole('textbox', { name: 'Starting point' })).toBeTruthy()
})

test('dragging the handle down hides the planner and dragging up restores it', () => {
  render(<DirectionsOverlay onDeviceLocation={vi.fn()} destination={centre} deviceLocation={null} onClose={vi.fn()} />)
  const handle = screen.getByRole('button', { name: 'Hide journey planner' })
  Object.assign(handle, { setPointerCapture: vi.fn(), releasePointerCapture: vi.fn() })
  fireEvent.pointerDown(handle, { pointerId: 1, clientY: 100, button: 0, isPrimary: true })
  fireEvent.pointerMove(handle, { pointerId: 1, clientY: 200 })
  fireEvent.pointerUp(handle, { pointerId: 1, clientY: 200 })
  expect(screen.getByRole('button', { name: 'Show journey planner' })).toBeTruthy()
  fireEvent.click(handle, { detail: 1 })
  expect(screen.getByRole('button', { name: 'Show journey planner' })).toBeTruthy()
  fireEvent.pointerDown(handle, { pointerId: 2, clientY: 200, button: 0, isPrimary: true })
  fireEvent.pointerMove(handle, { pointerId: 2, clientY: 100 })
  fireEvent.pointerUp(handle, { pointerId: 2, clientY: 100 })
  expect(screen.getByRole('button', { name: 'Hide journey planner' })).toBeTruthy()
})

test('enlarge opens only the map and back or Escape restores the unchanged journey', async () => {
  vi.mocked(getDirections).mockResolvedValue(route)
  const close = vi.fn()
  render(<DirectionsOverlay onDeviceLocation={vi.fn()} destination={centre} deviceLocation={{ latitude: 1.3, longitude: 103.8 }} onClose={close} />)
  fireEvent.click(screen.getByRole('button', { name: 'Get directions' }))
  await screen.findByText('Head east on Maxwell Road')
  fireEvent.click(screen.getByRole('button', { name: 'Enlarge route map' }))
  expect(screen.queryByRole('button', { name: 'Back to location' })).toBeNull()
  expect(screen.queryByRole('textbox', { name: 'Destination' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Back to directions' }))
  expect((screen.getByRole('textbox', { name: 'Destination' }) as HTMLInputElement).value).toBe(centre.name)
  expect(screen.getByText('Head east on Maxwell Road')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Enlarge route map' }))
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.getByRole('button', { name: 'Enlarge route map' })).toBeTruthy()
  expect(close).not.toHaveBeenCalled()
  expect(getDirections).toHaveBeenCalledOnce()
})


test('a pending route does not reopen a planner the user has hidden', async () => {
  let finish!: (value: typeof route) => void
  vi.mocked(getDirections).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
  render(<DirectionsOverlay onDeviceLocation={vi.fn()} destination={centre} deviceLocation={{ latitude: 1.3, longitude: 103.8 }} onClose={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Get directions' }))
  fireEvent.click(screen.getByRole('button', { name: 'Hide journey planner' }))
  const { act } = await import('@testing-library/react')
  await act(async () => { finish(route) })
  expect(screen.getByRole('button', { name: 'Show journey planner' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Enlarge route map' })).toBeTruthy()
  expect(screen.queryByRole('textbox', { name: 'Starting point' })).toBeNull()
})

test('granting device location updates the shared location used by the map', async () => {
  const onDeviceLocation = vi.fn()
  render(<DirectionsOverlay destination={centre} deviceLocation={null} onDeviceLocation={onDeviceLocation} onClose={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Use my location' }))
  await screen.findByDisplayValue('Your current location')
  expect(onDeviceLocation).toHaveBeenCalledWith({ latitude: 1.28, longitude: 103.845 })
})
