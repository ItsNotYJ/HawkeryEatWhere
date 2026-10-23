// @vitest-environment happy-dom
// Directions handoff and the closed centre warning.
// The external map service is stubbed, so no window opens during the run.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { CentreRecord } from '../src/lib/centreData/models'
import CentreDetailsScreen from '../src/features/search/centreDetails/CentreDetailsScreen'
import ClosedCentreWarning from '../src/features/search/ClosedCentreWarning'
import { openDirections } from '../src/features/search/directions'
import { resetDeviceLocationSession } from '../src/features/search/locationSession'
import SearchScreen from '../src/features/search/SearchScreen'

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

test('directions open the configured map service with the centre as destination', () => {
  expect(openDirections(centre)).toBe('opened')
  expect(openSpy).toHaveBeenCalledTimes(1)

  const [url, target] = openSpy.mock.calls[0] as [string, string]
  expect(url).toContain('destination=1.2799,103.8469')
  expect(target).toBe('_blank')
})

test('a centre without coordinates never opens the map service', () => {
  const noCoordinates = { ...centre, latitude: Number.NaN }

  expect(openDirections(noCoordinates)).toBe('unavailable')
  expect(openSpy).not.toHaveBeenCalled()
})

test('a null window handle does not falsely report a blocked map', () => {
  openSpy.mockReturnValue(null)

  expect(openDirections(centre)).toBe('opened')
})

test('a failed launch keeps the address available to the user', async () => {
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

test('directions to a centre closed on the selected date warn before the map opens', async () => {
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

  expect(openSpy).toHaveBeenCalledTimes(1)
})
