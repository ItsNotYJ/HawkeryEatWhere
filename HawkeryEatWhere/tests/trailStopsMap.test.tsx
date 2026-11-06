// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import * as L from 'leaflet'
import { getDirections } from '../src/features/search/directions'
import TrailStopsMap from '../src/features/trails/TrailStopsMap'

const location = vi.hoisted(() => ({ cached: vi.fn(), request: vi.fn() }))
vi.mock('../src/features/search/locationSession', () => ({ cachedDeviceLocation: location.cached, requestDeviceLocation: location.request }))
vi.mock('../src/features/search/directions', () => ({ getDirections: vi.fn() }))
const points = [
  { stopId: 'a', order: 1, name: 'First centre', latitude: 1.3, longitude: 103.8 },
  { stopId: 'b', order: 2, name: 'Second centre', latitude: 1.31, longitude: 103.81 },
  { stopId: 'c', order: 3, name: 'Third centre', latitude: 1.32, longitude: 103.82 },
]
let resize!: ResizeObserverCallback
const route = { points: [[1.3, 103.8], [1.31, 103.81]] as [number, number][], distance: 500, duration: 300, steps: [] }
let oldSvg: boolean
beforeEach(() => {
  location.cached.mockReset().mockReturnValue(null)
  location.request.mockReset().mockResolvedValue(null)
  vi.stubGlobal('navigator', { permissions: { query: vi.fn().mockResolvedValue({ state: 'prompt' }) } })
  oldSvg = L.Browser.svg
  L.Browser.svg = true
  vi.mocked(getDirections).mockReset().mockResolvedValue(route)
  vi.stubGlobal('ResizeObserver', class { constructor(callback: ResizeObserverCallback) { resize = callback } observe() {} disconnect() {} })
})
afterEach(() => { cleanup(); L.Browser.svg = oldSvg; vi.restoreAllMocks(); vi.unstubAllGlobals() })

function showMap() {
  const element = screen.getByRole('region', { name: /Map of .* trail stops/ })
  Object.defineProperties(element, { clientWidth: { configurable: true, value: 320 }, clientHeight: { configurable: true, value: 260 } })
  act(() => { resize([], {} as ResizeObserver) })
}

test('walking routes connect every ordered stop and completion changes do not refetch routes', async () => {
  const view = render(<TrailStopsMap points={points} />)
  await screen.findByText('1.0 km between checkpoints.')
  expect(getDirections).toHaveBeenCalledTimes(2)
  expect(getDirections).toHaveBeenNthCalledWith(1, { start: { latitude: 1.3, longitude: 103.8 }, end: { latitude: 1.31, longitude: 103.81 }, mode: 'walk' })
  const map = screen.getByRole('region', { name: 'Map of 3 trail stops' })
  Object.defineProperties(map, { clientWidth: { configurable: true, value: 320 }, clientHeight: { configurable: true, value: 260 } })
  act(() => { resize([], {} as ResizeObserver) })
  expect(view.container.querySelectorAll('.trails-checkpoint')).toHaveLength(3)
  expect(view.container.querySelector('.leaflet-control-attribution')).toBeNull()
  expect(view.container.querySelector('.trails-map-credit img')?.getAttribute('alt')).toBe('OneMap logo')
  view.rerender(<TrailStopsMap points={points} completedStopIds={['b']} />)
  expect(getDirections).toHaveBeenCalledTimes(2)
  expect(view.container.querySelector('.trails-checkpoint[data-stop="2"]')?.textContent).toBe('2✓')
})

test('resizing the modal invalidates size and refits padded checkpoint and route bounds', async () => {
  const fit = vi.spyOn(L.Map.prototype, 'fitBounds')
  const invalidate = vi.spyOn(L.Map.prototype, 'invalidateSize')
  render(<TrailStopsMap points={points} />)
  await screen.findByText('1.0 km between checkpoints.')
  fit.mockClear()
  act(() => { resize([], {} as ResizeObserver) })
  expect(invalidate).toHaveBeenCalledWith({ pan: false })
  // The fake DOM has no layout. The real browser check verifies fitting after the modal becomes visible.
  const map = screen.getByRole('region', { name: 'Map of 3 trail stops' })
  Object.defineProperties(map, { clientWidth: { configurable: true, value: 320 }, clientHeight: { configurable: true, value: 260 } })
  act(() => { resize([], {} as ResizeObserver) })
  expect(fit).toHaveBeenLastCalledWith(expect.anything(), { padding: [28, 28], maxZoom: 16, animate: false })
  expect(fit.mock.calls.at(-1)![0]).toEqual(L.latLngBounds([[1.3, 103.8], [1.32, 103.82]]).pad(0.1))
})

test('switching travel modes clears stale geometry and can recover a failed section', async () => {
  render(<TrailStopsMap points={points} />)
  await screen.findByText('1.0 km between checkpoints.')
  vi.mocked(getDirections).mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce(route)
  fireEvent.click(screen.getByRole('button', { name: 'Public transport' }))
  await screen.findByText(/could not load 1 of 2/)
  expect(vi.mocked(getDirections).mock.calls.slice(-2).every(([input]) => input.mode === 'pt')).toBe(true)
  vi.mocked(getDirections).mockResolvedValue(route)
  fireEvent.click(screen.getByRole('button', { name: 'Retry route' }))
  await screen.findByText(/Each section uses current public transport schedules/)
  fireEvent.click(screen.getByRole('button', { name: 'Car', exact: true }))
  await waitFor(() => expect(vi.mocked(getDirections).mock.calls.slice(-2).every(([input]) => input.mode === 'drive')).toBe(true))
})

test('a single checkpoint never requests directions', () => {
  render(<TrailStopsMap points={points.slice(0, 1)} />)
  expect(screen.getByText(/One checkpoint/)).toBeTruthy()
  expect(screen.queryByRole('group', { name: 'Trail travel mode' })).toBeNull()
  expect(getDirections).not.toHaveBeenCalled()
})

test('a late walking result cannot replace the currently selected car route', async () => {
  let finishWalk!: (value: typeof route) => void
  vi.mocked(getDirections).mockImplementationOnce(() => new Promise(resolve => { finishWalk = resolve }))
    .mockResolvedValueOnce({ ...route, distance: 2000 })
  render(<TrailStopsMap points={points.slice(0, 2)} />)
  fireEvent.click(screen.getByRole('button', { name: 'Car', exact: true }))
  await screen.findByText('2.0 km between checkpoints.')
  await act(async () => { finishWalk({ ...route, distance: 9999 }) })
  expect(screen.getByText('2.0 km between checkpoints.')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Car', exact: true }).getAttribute('aria-pressed')).toBe('true')
})


test('fullscreen retains the map, travel mode and route and Escape restores inline view and focus', async () => {
  const removeMap = vi.spyOn(L.Map.prototype, 'remove')
  const view = render(<TrailStopsMap points={points} />)
  await screen.findByText('1.0 km between checkpoints.')
  fireEvent.click(screen.getByRole('button', { name: 'Car', exact: true }))
  await screen.findByText('1.0 km between checkpoints.')
  const expand = screen.getByRole('button', { name: 'View trail map fullscreen' })
  expand.focus()
  const element = screen.getByRole('region', { name: 'Map of 3 trail stops' })
  const calls = vi.mocked(getDirections).mock.calls.length
  fireEvent.click(expand)
  const dialog = screen.getByRole('dialog', { name: 'Trail route map' })
  expect(dialog.classList.contains('is-expanded')).toBe(true)
  expect(screen.getByRole('region', { name: 'Map of 3 trail stops' })).toBe(element)
  expect(screen.getByRole('button', { name: 'Car', exact: true }).getAttribute('aria-pressed')).toBe('true')
  expect(vi.mocked(getDirections).mock.calls.length).toBe(calls)
  const cancel = new Event('cancel', { cancelable: true, bubbles: true })
  fireEvent(dialog, cancel)
  expect(cancel.defaultPrevented).toBe(true)
  expect(screen.queryByRole('dialog', { name: 'Trail route map' })).toBeNull()
  expect(screen.getByRole('region', { name: 'Map of 3 trail stops' })).toBe(element)
  expect(document.activeElement).toBe(expand)
  expect(view.container.querySelector('.trails-map-credit')).toBeTruthy()
  expect(removeMap).not.toHaveBeenCalled()
})

test('known location gets the shared marker, while explicit centring refreshes coordinates and handles denial', async () => {
  location.cached.mockReturnValue({ latitude: 1.3, longitude: 103.8 })
  const fly = vi.spyOn(L.Map.prototype, 'flyTo').mockImplementation(function () { return this })
  const view = render(<TrailStopsMap points={points.slice(0, 1)} />)
  showMap()
  expect(view.container.querySelectorAll('.search-device-marker')).toHaveLength(1)
  expect(view.container.querySelector('.search-device-marker [aria-label="Your location"]')).toBeTruthy()
  expect(location.request).not.toHaveBeenCalled()
  let finish!: (value: { latitude: number; longitude: number } | null) => void
  location.request.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const focus = screen.getByRole('button', { name: 'Centre on my location' })
  fireEvent.click(focus)
  expect(focus.getAttribute('aria-busy')).toBe('true')
  expect(focus.hasAttribute('disabled')).toBe(true)
  await act(async () => { finish({ latitude: 1.31, longitude: 103.81 }) })
  expect(fly).toHaveBeenCalledWith([1.31, 103.81], 16, expect.anything())
  expect(view.container.querySelectorAll('.search-device-marker')).toHaveLength(1)
  location.request.mockResolvedValueOnce(null)
  fireEvent.click(focus)
  expect(await screen.findByText(/Location is unavailable/)).toBeTruthy()
  expect(focus.hasAttribute('disabled')).toBe(false)
  expect(view.container.querySelectorAll('.search-device-marker')).toHaveLength(1)
})

test('opening a trail does not prompt for location without permission, and pins use smaller icons', async () => {
  const markers = vi.spyOn(L.Marker.prototype, 'addTo')
  render(<TrailStopsMap points={points.slice(0, 1)} />)
  await act(async () => {})
  expect(location.request).not.toHaveBeenCalled()
  const pin = markers.mock.contexts.find(marker => marker.options.title?.startsWith('Stop 1'))!
  expect(pin.options.icon?.options.iconSize).toEqual([26, 26])
  expect(pin.options.icon?.options.iconAnchor).toEqual([13, 13])
})

test('previously granted location is loaded without prompting and markers disappear with the map', async () => {
  Object.assign(navigator, { permissions: { query: vi.fn().mockResolvedValue({ state: 'granted' }) } })
  location.request.mockResolvedValue({ latitude: 1.3, longitude: 103.8 })
  const remove = vi.spyOn(L.Marker.prototype, 'remove')
  const view = render(<TrailStopsMap points={points.slice(0, 1)} />)
  showMap()
  await waitFor(() => expect(view.container.querySelector('.search-device-marker')).toBeTruthy())
  expect(location.request).toHaveBeenCalledOnce()
  view.unmount()
  expect(remove).toHaveBeenCalled()
})


test('manual zoom survives resize and completion updates without recreating tiles or fetching routes', async () => {
  const remove = vi.spyOn(L.Map.prototype, 'remove')
  const tiles = vi.spyOn(L.TileLayer.prototype, 'addTo')
  const fit = vi.spyOn(L.Map.prototype, 'fitBounds')
  const view = render(<TrailStopsMap points={points} />)
  await screen.findByText('1.0 km between checkpoints.')
  showMap()
  const layer = tiles.mock.contexts[0]
  const map = (layer as L.TileLayer & { _map: L.Map })._map
  expect(layer.options).toMatchObject({ updateWhenZooming: false, updateWhenIdle: true, keepBuffer: 4 })
  act(() => { map.setZoom(17) })
  fit.mockClear()
  act(() => { resize([], {} as ResizeObserver) })
  view.rerender(<TrailStopsMap points={points.map(point => ({ ...point }))} completedStopIds={['a']} />)
  expect(map.getZoom()).toBe(17)
  expect(fit).not.toHaveBeenCalled()
  expect(remove).not.toHaveBeenCalled()
  expect(tiles).toHaveBeenCalledOnce()
  expect(getDirections).toHaveBeenCalledTimes(2)
  expect(view.container.querySelector('.route-direction-arrow')).toBeTruthy()
})
