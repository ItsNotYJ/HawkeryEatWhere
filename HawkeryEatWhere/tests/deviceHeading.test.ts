// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from 'vitest'
import * as L from 'leaflet'
import { attachDeviceHeading, deviceHeading } from '../src/features/search/deviceHeading'
import { addDeviceLocationMarker } from '../src/features/search/deviceLocationMarker'

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.replaceChildren() })

test('heading uses true compass data, handles landscape and rejects relative or invalid readings', () => {
  const reading = (values: object) => values as DeviceOrientationEvent
  expect(deviceHeading(reading({ webkitCompassHeading: 45 }))).toBe(45)
  expect(deviceHeading(reading({ absolute: true, alpha: 90 }))).toBe(270)
  expect(deviceHeading(reading({ absolute: true, alpha: 90 }), 90)).toBe(0)
  expect(deviceHeading(reading({ absolute: false, alpha: 90 }))).toBeNull()
  expect(deviceHeading(reading({ absolute: true, alpha: NaN }))).toBeNull()
  expect(deviceHeading(reading({ webkitCompassHeading: 90, webkitCompassAccuracy: -1 }))).toBeNull()
})

test('compass permission is explicit, updates only the pin and cleans up listeners', async () => {
  const permission = vi.fn().mockResolvedValueOnce('denied').mockResolvedValue('granted')
  vi.stubGlobal('DeviceOrientationEvent', { requestPermission: permission })
  const container = document.createElement('div')
  document.body.append(container)
  const map = L.map(container).setView([1.3, 103.8], 16)
  const marker = addDeviceLocationMarker(map, { latitude: 1.3, longitude: 103.8 })
  const zoom = map.getZoom()
  const center = map.getCenter()
  const button = container.querySelector<HTMLButtonElement>('.map-compass-button')!
  expect(permission).not.toHaveBeenCalled()
  button.click()
  await vi.waitFor(() => expect(button.textContent).toBe('Compass unavailable. Retry'))
  button.click()
  await vi.waitFor(() => expect(button.textContent).toBe('Waiting for compass'))
  const event = new Event('deviceorientation')
  Object.assign(event, { webkitCompassHeading: 120 })
  window.dispatchEvent(event)
  expect(marker.getElement()?.style.getPropertyValue('--device-heading')).toBe('120deg')
  expect(marker.getElement()?.classList.contains('has-heading')).toBe(true)
  expect(map.getZoom()).toBe(zoom)
  expect(map.getCenter()).toEqual(center)
  const remove = vi.spyOn(window, 'removeEventListener')
  marker.remove()
  expect(container.querySelector('.map-compass-button')).toBeNull()
  expect(remove).toHaveBeenCalledWith('deviceorientation', expect.any(Function))
  map.remove()
})

test('unsupported devices keep their location marker without a compass control', () => {
  vi.stubGlobal('DeviceOrientationEvent', undefined)
  const marker = { on: vi.fn() } as unknown as L.Marker
  attachDeviceHeading({} as L.Map, marker)
  expect(marker.on).not.toHaveBeenCalled()
})
