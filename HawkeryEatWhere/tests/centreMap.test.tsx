// @vitest-environment happy-dom
// Smoke test for the real Leaflet integration. Every other screen test mocks the map,
// so this is the only place where Leaflet itself is mounted and torn down.
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { useState } from 'react'
import type { CentreMapProps } from '../src/features/search/CentreMap'

afterEach(cleanup)

test('device pin follows coordinates and background taps zoom out around the selected centre', async () => {
  vi.stubEnv('VITE_MAPTILER_KEY', '')
  vi.resetModules()
  const L = await import('leaflet')
  const flyTo = vi.spyOn(L.Map.prototype, 'flyTo').mockImplementation(function (this: L.Map, location, zoom) {
    return this.setView(location, zoom)
  })
  const { default: CentreMap } = await import('../src/features/search/CentreMap')
  const centre = {
    id: 'nea_1', name: 'Amoy Street Food Centre', address: null, postalCode: '069111',
    latitude: 1.2799, longitude: 103.8469, centreType: 'hawker centre',
    stallCount: null, status: null, photoUrl: null,
  }
  function SearchMap({ deviceLocation }: Pick<CentreMapProps, 'deviceLocation'>) {
    const [selectedCentreId, select] = useState<string | null>(null)
    return <CentreMap centres={[centre]} origin={{ latitude: 1.28, longitude: 103.845 }}
      deviceLocation={deviceLocation} selectedCentreId={selectedCentreId}
      onSelect={select} onDeselect={() => select(null)} onOpen={() => {}}
      favouriteIds={new Set()} favouritePendingId={null} favouriteError={null}
      onToggleFavourite={() => {}} onDirections={() => {}} />
  }
  const view = render(<SearchMap />)
  expect((view.getByRole('button', { name: 'Focus on current location' }) as HTMLButtonElement).disabled).toBe(true)
  expect(view.container.querySelector('.search-device-marker')).toBeNull()
  view.rerender(<SearchMap deviceLocation={{ latitude: 1.28, longitude: 103.845 }} />)
  expect(view.container.querySelectorAll('.search-device-marker')).toHaveLength(1)
  expect(view.container.querySelector('[title="Your location"]')).toBeTruthy()
  const marker = vi.spyOn(L.Marker.prototype, 'addTo')
  view.rerender(<SearchMap deviceLocation={{ latitude: 1.29, longitude: 103.85 }} />)
  expect(marker.mock.contexts.find((item) => item.options.title === 'Your location')?.getLatLng()).toEqual(L.latLng(1.29, 103.85))
  expect(view.container.querySelectorAll('.search-device-marker')).toHaveLength(1)
  fireEvent.click(view.container.querySelector('.search-centre-marker')!)
  expect(flyTo.mock.calls.at(-1)?.[1]).toBe(16)
  expect(view.container.querySelector('.is-selected')).toBeTruthy()
  fireEvent.click(view.container.querySelector('.leaflet-container')!)
  expect(flyTo).toHaveBeenLastCalledWith([centre.latitude, centre.longitude], 12, expect.anything())
  expect(view.container.querySelector('.is-selected')).toBeNull()
  expect(view.container.querySelector('.leaflet-popup')).toBeNull()
  fireEvent.click(view.container.querySelector('.search-centre-marker')!)
  fireEvent.click(view.getByRole('button', { name: 'Focus on current location' }))
  expect(flyTo).toHaveBeenLastCalledWith([1.29, 103.85], 16, expect.anything())
  expect(view.container.querySelector('.is-selected')).toBeNull()
  view.rerender(<SearchMap deviceLocation={null} />)
  expect(view.container.querySelector('.search-device-marker')).toBeNull()
  view.unmount()
  marker.mockRestore()
  flyTo.mockRestore()
  vi.unstubAllEnvs()
})

test('centre pins and popup actions remain usable when OneMap tiles fail', async () => {
  vi.stubEnv('VITE_MAPTILER_KEY', '')
  vi.resetModules()

  const L = await import('leaflet')
  const mapSize = vi.spyOn(L.Map.prototype, 'getSize').mockImplementation(() => L.point(360, 600))
  const flyTo = vi.spyOn(L.Map.prototype, 'flyTo')
  const bindPopup = vi.spyOn(L.Marker.prototype, 'bindPopup')
  const tileLayer = vi.spyOn(L.TileLayer.prototype, 'addTo')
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
      onDeselect={() => {}}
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
  const tiles = tileLayer.mock.instances[0] as L.TileLayer
  expect(tiles.getTileUrl({ x: 3229, y: 2033, z: 12 } as L.Coords)).toContain('https://www.onemap.gov.sg/maps/tiles/Default/')
  expect(tiles.options).toMatchObject({ minZoom: 11, maxZoom: 18, maxNativeZoom: 18, detectRetina: false })
  expect(view.container.querySelector('.leaflet-control-attribution')?.textContent).toContain('Singapore Land Authority')
  expect(view.container.querySelector('.leaflet-control-attribution img')?.getAttribute('src')).toContain('/om_logo.png')
  const { act } = await import('@testing-library/react')
  act(() => { tiles.fire('tileerror', { coords: { z: 18, x: 1, y: 1 } }) })
  expect(view.container.textContent).toContain('Map tiles could not load. Centre pins and results remain available.')
  expect(view.container.querySelector('.search-centre-marker')).toBeTruthy()
  const map = (tiles as L.TileLayer & { _map: L.Map })._map
  act(() => { map.setZoom(25) })
  expect(map.getZoom()).toBe(18)
  expect((view.getByRole('button', { name: 'Zoom in' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(view.getByRole('button', { name: 'Zoom out' }))
  expect(map.getZoom()).toBe(17)
  act(() => { map.setZoom(0) })
  expect(map.getZoom()).toBe(map.getMinZoom())
  expect(map.getMinZoom()).toBe(12)
  expect(L.latLngBounds(map.options.maxBounds!).toBBoxString()).toBe('103.535,1.144,104.502,1.494')
  expect(map.options.maxBoundsViscosity).toBe(1)
  expect((view.getByRole('button', { name: 'Zoom out' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(view.getByRole('button', { name: 'Zoom in' }))
  expect(map.getZoom()).toBe(13)
  act(() => { tiles.fire('tileunload', { tile: document.createElement('img'), coords: { z: 18, x: 1, y: 1 } }) })
  expect(view.container.textContent).not.toContain('Map tiles could not load.')
  tileLayer.mockRestore()
  view.unmount()
  flyTo.mockRestore()
  bindPopup.mockRestore()
  mapSize.mockRestore()
  vi.unstubAllEnvs()
})

test('the map mounts and unmounts OneMap without a tile key', async () => {
  vi.stubEnv('VITE_MAPTILER_KEY', '')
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
      onDeselect={() => {}}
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

test('dense result sets share marker groups and callback changes do not rebuild them', async () => {
  vi.resetModules()
  const L = await import('leaflet')
  const { default: CentreMap } = await import('../src/features/search/CentreMap')
  const rows = Array.from({ length: 12000 }, (_, index) => ({ id: String(index), name: `Shop ${index}`, address: null, postalCode: null, latitude: 1.3, longitude: 103.8, centreType: 'supermarket' as const, stallCount: null, status: null, photoUrl: null }))
  const props: CentreMapProps = { centres: rows, origin: { latitude: 1.3, longitude: 103.8 }, deviceLocation: { latitude: 1.3, longitude: 103.8 }, selectedCentreId: null, onDeselect: () => {}, onSelect: () => {}, onOpen: () => {}, favouriteIds: new Set(), favouritePendingId: null, favouriteError: null, onToggleFavourite: () => {}, onDirections: () => {} }
  const add = vi.spyOn(L.Marker.prototype, 'addTo')
  const view = render(<CentreMap {...props} />)
  expect(view.container.querySelectorAll('.search-map-cluster')).toHaveLength(1)
  expect(view.container.querySelector('.search-map-cluster')?.textContent).toBe('12000')
  expect((view.container.querySelector('.leaflet-deviceLocation-pane') as HTMLElement).style.zIndex).toBe('750')
  const initial = add.mock.calls.length
  const latestSelect = vi.fn()
  view.rerender(<CentreMap {...props} onSelect={latestSelect} onOpen={() => {}} onDirections={() => {}} />)
  expect(add.mock.calls).toHaveLength(initial)
  const maximum = vi.spyOn(L.Map.prototype, 'getMaxZoom').mockReturnValue(12)
  fireEvent.click(view.container.querySelector('.search-map-cluster')!)
  expect(view.container.querySelectorAll('.search-cluster-choices > button')).toHaveLength(42)
  fireEvent.click(view.getByRole('button', { name: 'Next locations' }))
  fireEvent.click(view.getByRole('button', { name: 'Shop 40', exact: true }))
  expect(latestSelect).toHaveBeenCalledWith('40')
  maximum.mockRestore()
  view.unmount()
  add.mockRestore()
})

test.each([
  ['supermarket', false, 'supermarket'],
  ['hawker or heartland merchant', true, 'budget'],
] as const)('%s pins open a summary with the correct category icon', async (centreType, budgetMeal, icon) => {
  vi.resetModules()
  const L = await import('leaflet')
  const flyTo = vi.spyOn(L.Map.prototype, 'flyTo').mockImplementation(function (this: L.Map, location, zoom) { return this.setView(location, zoom) })
  const { default: CentreMap } = await import('../src/features/search/CentreMap')
  const rows = [{ id: 'shop', name: 'Test shop', address: '1 Example Road', postalCode: '123456', latitude: 1.3, longitude: 103.8, centreType, budgetMeal, stallCount: null, status: null, photoUrl: null, source: { datasetId: 'gowhere', url: 'https://www.gowhere.gov.sg/cdcvouchers', fetchedAt: '', lastUpdatedAt: '' } }]
  function Map() {
    const [selected, select] = useState<string | null>(null)
    return <CentreMap centres={rows} origin={{ latitude: 1.3, longitude: 103.8 }} selectedCentreId={selected} onSelect={select} onDeselect={() => select(null)} onOpen={() => {}} onDirections={() => {}} onToggleFavourite={() => {}} favouriteIds={new Set()} favouritePendingId={null} favouriteError={null} />
  }
  const view = render(<Map />)
  expect(view.container.querySelector(`.search-pin-${icon} svg`)).toBeTruthy()
  fireEvent.click(view.container.querySelector(`.search-pin-${icon}`)!)
  expect(view.getByRole('button', { name: 'View Details for Test shop' })).toBeTruthy()
  expect(view.container.querySelector('.search-pin-bubble')?.textContent).toContain('CDC accepted')
  if (budgetMeal) expect(view.container.querySelector('.search-pin-bubble')?.textContent).toContain('Budget meals')
  view.unmount()
  flyTo.mockRestore()
})
