// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import NearbyMap from '../src/features/home/NearbyMap'
import type { CentreRecord } from '../src/lib/centreData/models'

const mocks = vi.hoisted(() => ({ cached: vi.fn(), locate: vi.fn(), discovery: vi.fn(), stores: vi.fn(), map: { getBoundsZoom: vi.fn(() => 11), setMinZoom: vi.fn(), setView: vi.fn(), on: vi.fn(), remove: vi.fn() }, createMap: vi.fn(), circle: vi.fn(), markers: [] as { on: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn>; title: string }[] }))
vi.mock('../src/features/search/locationSession', () => ({ cachedDeviceLocation: mocks.cached, requestDeviceLocation: mocks.locate }))
vi.mock('../src/lib/centreData/provider', () => ({ getCentreData: () => ({ fetchDiscoveryData: mocks.discovery }) }))
vi.mock('../src/lib/centreData/goWhere', () => ({ loadGoWhere: mocks.stores }))
vi.mock('../src/features/search/mapPin', () => ({ pinIcon: () => ({}) }))
vi.mock('../src/features/search/deviceLocationMarker', () => ({ addDeviceLocationMarker: vi.fn() }))
vi.mock('leaflet', () => ({
  map: (...args: unknown[]) => { mocks.createMap(...args); return mocks.map },
  circle: (...args: unknown[]) => { mocks.circle(...args); return { addTo: vi.fn() } },
  tileLayer: () => { const tile = { addTo: () => tile, on: vi.fn() }; return tile },
  marker: (_point: unknown, options: { title: string }) => {
    const marker = { addTo: () => marker, on: vi.fn(), remove: vi.fn(), title: options.title }
    mocks.markers.push(marker)
    return marker
  },
}))
const centre: CentreRecord = { id: 'near-hawker', name: 'Nearby hawker', latitude: 1.28, longitude: 103.845, address: null, postalCode: null, centreType: 'hawker centre', stallCount: null, status: null, photoUrl: null }
beforeEach(() => {
  vi.clearAllMocks(); mocks.markers.length = 0
  mocks.cached.mockReturnValue(null)
  mocks.locate.mockResolvedValue(null)
  mocks.map.setView.mockReturnValue(mocks.map)
  mocks.discovery.mockResolvedValue({ centres: [centre, { ...centre, id: 'far', latitude: 1.4 }] })
  mocks.stores.mockResolvedValue([{ ...centre, id: 'near-store', name: 'Nearby supermarket', centreType: 'supermarket' }, { ...centre, id: 'merchant', centreType: 'hawker or heartland merchant' }])
  Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async () => ({ state: 'prompt' }) } })
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

test('location stays user initiated until permission is granted and denial provides Search access', async () => {
  const open = vi.fn()
  render(<NearbyMap onOpen={open} />)
  expect(mocks.locate).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Use my location' }))
  await screen.findByText('Location is unavailable. Open Search to choose an area manually.')
  expect(mocks.discovery).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Open map' }))
  expect(open).toHaveBeenCalledWith()
})

test('cached location draws only nearby hawker centres and supermarkets, and all map entries open Search', async () => {
  mocks.cached.mockReturnValue({ latitude: 1.28, longitude: 103.845 })
  const open = vi.fn()
  const view = render(<NearbyMap onOpen={open} />)
  await waitFor(() => expect(mocks.markers).toHaveLength(2))
  expect(mocks.createMap.mock.calls[0][1]).toMatchObject({ zoomControl: true, maxBounds: [[1.144, 103.535], [1.494, 104.502]], maxBoundsViscosity: 1 })
  expect(mocks.createMap.mock.calls[0][1].dragging).not.toBe(false)
  expect(mocks.createMap.mock.calls[0][1].touchZoom).not.toBe(false)
  expect(mocks.circle).toHaveBeenCalledWith([1.28, 103.845], expect.objectContaining({ radius: 12000, interactive: false }))
  expect(mocks.map.setView).toHaveBeenCalledWith([1.28, 103.845], 15)
  expect(mocks.markers.map(marker => marker.title)).toEqual(['Nearby hawker', 'Nearby supermarket'])
  mocks.markers[1].on.mock.calls[0][1]()
  expect(open).toHaveBeenCalledWith('near-store')
  mocks.map.on.mock.calls.find(call => call[0] === 'click')![1]()
  expect(open).toHaveBeenLastCalledWith()
  view.unmount()
  expect(mocks.map.remove).toHaveBeenCalledOnce()
  expect(mocks.markers.every(marker => marker.remove.mock.calls.length === 1)).toBe(true)
})

test('already granted permission centres the preview automatically', async () => {
  Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async () => ({ state: 'granted' }) } })
  mocks.locate.mockResolvedValue({ latitude: 1.28, longitude: 103.845 })
  render(<NearbyMap onOpen={vi.fn()} />)
  await screen.findByRole('region', { name: 'Nearby hawker centres and supermarkets around your location' })
  expect(mocks.locate).toHaveBeenCalledOnce()
})

test('a location service failure keeps the manual Search fallback usable', async () => {
  mocks.locate.mockRejectedValue(new Error('Browser location failed'))
  render(<NearbyMap onOpen={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Use my location' }))
  await screen.findByText('Location is unavailable. Open Search to choose an area manually.')
  expect(screen.getByRole('button', { name: 'Use my location' }).hasAttribute('disabled')).toBe(false)
})

test('one failed dataset preserves usable places from the other source', async () => {
  mocks.cached.mockReturnValue({ latitude: 1.28, longitude: 103.845 })
  mocks.discovery.mockRejectedValue(new Error('Unavailable'))
  render(<NearbyMap onOpen={vi.fn()} />)
  await screen.findByText('Some nearby places could not be loaded.')
  expect(mocks.markers.map(marker => marker.title)).toEqual(['Nearby supermarket'])
  expect(screen.getByRole('button', { name: 'Reload nearby places' })).toBeTruthy()
})

test('the fixed radius includes a centre six km away without moving the user origin', async () => {
  mocks.cached.mockReturnValue({ latitude: 1.28, longitude: 103.845 })
  mocks.discovery.mockResolvedValue({ centres: [{ ...centre, latitude: 1.33, name: 'Six km away' }, { ...centre, latitude: 1.4, name: 'Outside radius' }] })
  render(<NearbyMap onOpen={vi.fn()} />)
  await screen.findByText(/within 12 km/)
  expect(mocks.markers.map(marker => marker.title)).toEqual(['Six km away', 'Nearby supermarket'])
  expect(mocks.discovery).toHaveBeenCalledOnce()
  expect(mocks.map.on.mock.calls.some(call => call[0] === 'moveend')).toBe(false)
})
