// @vitest-environment happy-dom
// Loading and failure behaviour of the Search screen. The access module is replaced by a
// controllable mock so a typed endpoint failure can be produced on demand.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import SearchScreen from '../src/features/search/SearchScreen'
import { resetDeviceLocationSession } from '../src/features/search/locationSession'

const state = vi.hoisted(() => ({ failures: 0, calls: 0 }))

vi.mock('../src/lib/centreData/provider', async () => {
  const { stubCentreData } = await import('../src/lib/centreData/stub')
  const { CentreDataError } = await import('../src/lib/centreData/centreData')

  // One stable module object, like the real provider returns, so the screen does not
  // treat every render as a new data source.
  const module = {
    async fetchDiscoveryData() {
      state.calls += 1
      if (state.failures > 0) {
        state.failures -= 1
        throw new CentreDataError('rate_limited')
      }

      return stubCentreData.fetchDiscoveryData()
    },
    lookupCentre: (centreId: string) => stubCentreData.lookupCentre(centreId),
  }

  return { getCentreData: () => module }
})

vi.mock('../src/features/search/CentreMap', () => ({
  default: () => <div data-testid="map" />,
}))

beforeEach(() => {
  resetDeviceLocationSession()
  state.failures = 0
  state.calls = 0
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
})

test('a typed endpoint failure is shown and the retry re-issues the request', async () => {
  state.failures = 1

  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: /Centres Nearby/ }))

  expect(await screen.findByText(/rate limited/)).toBeTruthy()
  expect(state.calls).toBe(1)

  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

  expect(await screen.findByText('Maxwell Food Centre')).toBeTruthy()
  expect(state.calls).toBe(2)
})
