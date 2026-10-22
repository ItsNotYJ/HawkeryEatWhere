// @vitest-environment happy-dom
// Smoke test for the real Leaflet integration. Every other screen test mocks the map,
// so this is the only place where Leaflet itself is mounted and torn down.
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'

afterEach(cleanup)

test('centre pins remain visible without a tile key', async () => {
  vi.stubEnv('VITE_MAPTILER_KEY', '')
  vi.resetModules()

  const L = await import('leaflet')
  const mapSize = vi.spyOn(L.Map.prototype, 'getSize').mockImplementation(() => L.point(360, 600))
  const flyTo = vi.spyOn(L.Map.prototype, 'flyTo')
  const bindPopup = vi.spyOn(L.Marker.prototype, 'bindPopup')
  const { default: CentreMap } = await import('../src/features/search/CentreMap')
  const onOpen = vi.fn()
  const onToggleFavourite = vi.fn()
  const onDirections = vi.fn()
  const view = render(
    <CentreMap
      centres={[{
        id: 'nea_1', name: 'Amoy Street Food Centre', address: null, postalCode: '069111',
        latitude: 1.2799, longitude: 103.8469, centreType: 'hawker centre',
        stallCount: null, status: null, photoUrl: null,
      }]}
      origin={{ latitude: 1.28, longitude: 103.845 }}
      selectedCentreId="nea_1"
      onSelect={() => {}}
      onOpen={onOpen}
      favouriteIds={new Set()}
      favouritePendingId={null}
      favouriteError={null}
      onToggleFavourite={onToggleFavourite}
      onDirections={onDirections}
    />,
  )

  expect(view.container.querySelector('.search-centre-marker')).toBeTruthy()
  const focus = flyTo.mock.calls[0]?.[0]
  expect(focus).toBeTruthy()
  const pinY = L.CRS.EPSG3857.latLngToPoint(L.latLng(1.2799, 103.8469), 16).y
  const focusY = L.CRS.EPSG3857.latLngToPoint(L.latLng(focus), 16).y
  expect(pinY - focusY).toBeCloseTo(100, 0)
  expect(bindPopup.mock.calls[0]?.[1]).toMatchObject({ autoPan: false })
  expect(view.container.textContent).toContain('Amoy Street Food Centre')
  expect(view.container.textContent).toMatch(/S069111, Distance: \d+\.\d km/)
  fireEvent.click(view.getByRole('button', { name: 'View Details for Amoy Street Food Centre' }))
  expect(onOpen).toHaveBeenCalledWith('nea_1')
  fireEvent.click(view.getByRole('button', { name: 'Save to Favourites' }))
  expect(onToggleFavourite).toHaveBeenCalledWith(expect.objectContaining({ id: 'nea_1' }))
  fireEvent.click(view.getByRole('button', { name: 'Directions to Amoy Street Food Centre' }))
  expect(onDirections).toHaveBeenCalledWith(expect.objectContaining({ id: 'nea_1' }))
  expect(view.container.textContent).toContain('Map background needs a MapTiler key')
  view.unmount()
  flyTo.mockRestore()
  bindPopup.mockRestore()
  mapSize.mockRestore()
  vi.unstubAllEnvs()
})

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
      onOpen={() => {}}
      favouriteIds={new Set()}
      favouritePendingId={null}
      favouriteError={null}
      onToggleFavourite={() => {}}
      onDirections={() => {}}
    />,
  )

  expect(view.container.querySelector('.leaflet-container')).toBeTruthy()
  expect(view.container.textContent).not.toContain('base map is unavailable')

  view.unmount()
  vi.unstubAllEnvs()
})
