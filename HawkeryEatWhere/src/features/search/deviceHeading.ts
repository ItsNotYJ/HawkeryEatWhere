import * as L from 'leaflet'

type CompassEvent = DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number }

// Convert only north referenced sensor readings to clockwise degrees. Relative rotation has no reliable north reference.
export function deviceHeading(event: CompassEvent, screenAngle = 0): number | null {
  const compass = event.webkitCompassHeading
  const heading = typeof compass === 'number' && Number.isFinite(compass) && (event.webkitCompassAccuracy === undefined || event.webkitCompassAccuracy >= 0)
    ? compass
    : event.absolute && typeof event.alpha === 'number' && Number.isFinite(event.alpha) ? 360 - event.alpha : null
  return heading === null ? null : ((heading + screenAngle) % 360 + 360) % 360
}

// Attach a compass to one device marker without moving the map. Permission prompts require an explicit button press.
// Unsupported or denied sensors leave the normal location dot visible. Remove listeners and controls with the marker.
export function attachDeviceHeading(map: L.Map, marker: L.Marker): void {
  const sensor = window.DeviceOrientationEvent as (typeof DeviceOrientationEvent & { requestPermission?: (absolute?: boolean) => Promise<string> }) | undefined
  if (!sensor) return
  let active = true
  const control = new L.Control({ position: 'bottomleft' })
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'map-compass-button'
  button.textContent = 'Enable compass'
  button.setAttribute('aria-live', 'polite')
  control.onAdd = () => { L.DomEvent.disableClickPropagation(button); L.DomEvent.disableScrollPropagation(button); return button }
  control.addTo(map)
  const update = (event: DeviceOrientationEvent) => {
    const angle = deviceHeading(event, window.screen.orientation?.angle ?? 0)
    if (angle === null) return
    const element = marker.getElement()
    element?.style.setProperty('--device-heading', `${angle}deg`)
    element?.classList.add('has-heading')
    element?.querySelector('[role="img"]')?.setAttribute('aria-label', `Your location, heading ${Math.round(angle)} degrees from north`)
    button.textContent = 'Compass on'
    button.disabled = true
  }
  const listen = () => {
    window.addEventListener('deviceorientationabsolute', update)
    window.addEventListener('deviceorientation', update)
  }
  if (!sensor.requestPermission) listen()
  button.onclick = async () => {
    button.disabled = true
    try {
      const permission = sensor.requestPermission ? await sensor.requestPermission(true) : 'granted'
      if (!active) return
      if (permission !== 'granted') throw new Error('denied')
      listen()
      button.textContent = 'Waiting for compass'
    } catch {
      if (!active) return
      button.textContent = 'Compass unavailable. Retry'
    } finally { if (active) button.disabled = false }
  }
  marker.on('remove', () => {
    active = false
    window.removeEventListener('deviceorientationabsolute', update)
    window.removeEventListener('deviceorientation', update)
    control.remove()
  })
}
