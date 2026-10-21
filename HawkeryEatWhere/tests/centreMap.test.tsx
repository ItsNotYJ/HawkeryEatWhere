// @vitest-environment happy-dom
// Smoke test for the real Leaflet integration. Every other screen test mocks the map,
// so this is the only place where Leaflet itself is mounted and torn down.
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'

afterEach(cleanup)

test('the map mounts and unmounts Leaflet when a tile key is configured', async () => {
  vi.stubEnv('VITE_MAPTILER_KEY', 'test-key')
  vi.resetModules()

  const { default: CentreMap } = await import('../src/features/search/CentreMap')

  const view = render(
    <CentreMap
      centres={[
        {
          id: 'nea_1',
          name: 'Amoy Street Food Centre',
          address: null,
          postalCode: '069111',
          latitude: 1.2799,
          longitude: 103.8469,
          centreType: 'hawker centre',
          stallCount: null,
          status: null,
          photoUrl: null,
        },
      ]}
      origin={{ latitude: 1.28, longitude: 103.845 }}
      selectedCentreId={null}
      onSelect={() => {}}
    />,
  )

  expect(view.container.querySelector('.leaflet-container')).toBeTruthy()
  expect(view.container.textContent).not.toContain('base map is unavailable')

  view.unmount()
  vi.unstubAllEnvs()
})
