// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import * as L from 'leaflet'
import RouteMap from '../src/features/search/RouteMap'

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

test('map controls work and resize preserves manual zoom after the initial visible fit', () => {
  let resize!: ResizeObserverCallback
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) { resize = callback }
    observe() {}
    disconnect() {}
  })
  const originalSvg = L.Browser.svg
  L.Browser.svg = true
  const fit = vi.spyOn(L.Map.prototype, 'fitBounds')
  const onExpand = vi.fn()
  const onCollapse = vi.fn()
  const props = {
    start: { latitude: 1.3, longitude: 103.8 }, end: { latitude: 1.31, longitude: 103.81 }, step: null,
    route: { points: [[1.3, 103.8], [1.31, 103.81]] as [number, number][], duration: 300, distance: 500, steps: [] },
    deviceLocation: null, expanded: false, onExpand, onCollapse,
  }
  try {
    const view = render(<RouteMap {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Enlarge route map' }))
    expect(onExpand).toHaveBeenCalledOnce()
    view.rerender(<RouteMap {...props} expanded />)
    fireEvent.click(screen.getByRole('button', { name: 'Back to directions' }))
    expect(onCollapse).toHaveBeenCalledOnce()
    const element = view.container.querySelector('.route-map')!
    Object.defineProperties(element, { clientWidth: { configurable: true, value: 360 }, clientHeight: { configurable: true, value: 400 } })
    fit.mockClear()
    act(() => { resize([], {} as ResizeObserver) })
    expect(fit).toHaveBeenCalledOnce()
    expect(fit.mock.calls[0][1]).toMatchObject({ maxZoom: 17, animate: false })
    fit.mockClear()
    act(() => { resize([], {} as ResizeObserver) })
    view.rerender(<RouteMap {...props} start={{ ...props.start }} end={{ ...props.end }} />)
    expect(fit).not.toHaveBeenCalled()
    expect(view.container.querySelectorAll('.route-direction-arrow').length).toBeGreaterThan(1)
    expect(view.container.querySelectorAll('.route-endpoint')).toHaveLength(2)
    view.unmount()
  } finally { L.Browser.svg = originalSvg }
})

test('device pin stays above route endpoints and focus uses device location rather than postal origin', () => {
  const fly = vi.spyOn(L.Map.prototype, 'flyTo').mockImplementation(function () { return this })
  const markers = vi.spyOn(L.Marker.prototype, 'addTo')
  const props = {
    start: { latitude: 1.3, longitude: 103.8 }, end: { latitude: 1.31, longitude: 103.81 }, route: null, step: null,
    deviceLocation: { latitude: 1.31, longitude: 103.81 }, expanded: false, onExpand: vi.fn(), onCollapse: vi.fn(),
  }
  const view = render(<RouteMap {...props} />)
  const pin = view.container.querySelector('.search-device-marker')!
  expect(pin.parentElement?.style.zIndex).toBe('750')
  expect(pin.parentElement?.style.pointerEvents).toBe('none')
  const marker = markers.mock.contexts.find((item) => item.options.title === 'Your location')!
  expect(marker.getLatLng()).toEqual(L.latLng(1.31, 103.81))
  expect(marker.options.pane).toBe('deviceLocation')
  expect(marker.options.icon?.options.iconSize).toEqual([20, 20])
  fireEvent.click(screen.getByRole('button', { name: 'Focus on current location' }))
  expect(fly).toHaveBeenLastCalledWith([1.31, 103.81], 16, expect.anything())
  view.rerender(<RouteMap {...props} expanded deviceLocation={{ latitude: 1.32, longitude: 103.82 }} />)
  expect(view.container.querySelectorAll('.search-device-marker')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Focus on current location' }))
  expect(fly).toHaveBeenLastCalledWith([1.32, 103.82], 16, expect.anything())
  view.rerender(<RouteMap {...props} deviceLocation={null} />)
  expect(view.container.querySelector('.search-device-marker')).toBeNull()
  expect((screen.getByRole('button', { name: 'Focus on current location' }) as HTMLButtonElement).disabled).toBe(true)
  expect(view.container.querySelector('.route-endpoint-start')).toBeTruthy()
})
