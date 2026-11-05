// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import * as L from 'leaflet'
import { getDirections } from '../src/features/search/directions'
import TrailStopsMap from '../src/features/trails/TrailStopsMap'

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
  oldSvg = L.Browser.svg
  L.Browser.svg = true
  vi.mocked(getDirections).mockReset().mockResolvedValue(route)
  vi.stubGlobal('ResizeObserver', class { constructor(callback: ResizeObserverCallback) { resize = callback } observe() {} disconnect() {} })
})
afterEach(() => { cleanup(); L.Browser.svg = oldSvg; vi.restoreAllMocks(); vi.unstubAllGlobals() })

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
  expect(fit).toHaveBeenLastCalledWith(expect.anything(), { padding: [32, 32], maxZoom: 14, animate: false })
  expect(fit.mock.calls.at(-1)![0]).toEqual(L.latLngBounds([[1.3, 103.8], [1.32, 103.82]]).pad(0.2))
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
