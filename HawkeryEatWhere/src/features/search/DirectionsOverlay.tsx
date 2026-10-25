import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import type { CentreRecord } from '../../lib/centreData/models'
import { isRouteLocation, type DirectionsRoute, type RouteMode } from '../../lib/routing'
import { getDirections } from './directions'
import { formatDistance } from './format'
import { requestDeviceLocation } from './locationSession'
import type { Coordinates } from './logic/distance'
import { lookupPostalCode } from './postalLookup'
import RouteMap from './RouteMap'
import './directions.css'

const MODES: { value: RouteMode; label: string; path: string }[] = [
  { value: 'walk', label: 'Walk', path: 'M13 5a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM7 22l3-7 3 3v4M6 12l3-5h4l2 5 4 1M10 8l-1 7 6 1' },
  { value: 'cycle', label: 'Cycle', path: 'M7 7h4l5 10M5 17l5-10 5 10H5M14 4h3M16 4l-1 3M9 4H6M9 4l1 3M8 17a4 4 0 1 0-8 0 4 4 0 0 0 8 0Zm16 0a4 4 0 1 0-8 0 4 4 0 0 0 8 0Z' },
  { value: 'drive', label: 'Drive', path: 'M5 10l2-6h10l2 6M4 10h16v9H4v-9ZM7 14h1m8 0h1M6 19v2m12-2v2' },
]

// Plan an in app journey. Requests run only on explicit action and stale responses cannot replace newer input.
export default function DirectionsOverlay({ destination, deviceLocation, onDeviceLocation, onClose }: {
  destination: CentreRecord; deviceLocation: Coordinates | null; onDeviceLocation: (location: Coordinates | null) => void; onClose: () => void
}) {
  const [origin, setOrigin] = useState<Coordinates | null>(() => isRouteLocation(deviceLocation) ? deviceLocation : null)
  const [startingPoint, setStartingPoint] = useState(isRouteLocation(deviceLocation) ? 'Your current location' : '')
  const [mode, setMode] = useState<RouteMode>('walk')
  const [route, setRoute] = useState<DirectionsRoute | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedStep, setSelectedStep] = useState<number | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [fullMap, setFullMap] = useState(false)
  const fullMapRef = useRef(false)
  const [dragOffset, setDragOffset] = useState(0)
  const drag = useRef<{ pointerId: number; y: number; delta: number } | null>(null)
  const ignoreClick = useRef(false)
  const routeSummary = useRef<HTMLDivElement>(null)
  const sheetContent = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const sequence = useRef(0)
  const controller = useRef<AbortController | null>(null)
  const [mapEnd] = useState(() => ({ latitude: destination.latitude, longitude: destination.longitude }))

  const cancelPending = useCallback(() => { sequence.current++; controller.current?.abort() }, [])
  function setMapExpanded(value: boolean) {
    fullMapRef.current = value
    setFullMap(value)
  }

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialog.current?.focus()
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        if (fullMapRef.current) setMapExpanded(false)
        else onClose()
      }
      if (event.key !== 'Tab') return
      const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input, a[href], summary') ?? [])
        .filter((element) => element.getClientRects().length > 0)
      const first = controls[0]
      const last = controls[controls.length - 1]
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    document.addEventListener('keydown', keydown)
    return () => {
      cancelPending()
      document.removeEventListener('keydown', keydown)
      if (previous?.isConnected) previous.focus()
    }
  }, [onClose, cancelPending])

  useEffect(() => {
    if (sheetContent.current) sheetContent.current.scrollTop = 0
    if (route) routeSummary.current?.focus({ preventScroll: true })
  }, [route])

  function invalidate() {
    cancelPending()
    setBusy(false); setError(null); setRoute(null); setSelectedStep(null)
  }

  async function locate() {
    invalidate()
    const request = ++sequence.current
    setBusy(true)
    const location = await requestDeviceLocation()
    if (sequence.current !== request) return
    setBusy(false)
    if (!isRouteLocation(location)) {
      setError('Current location unavailable. Enter your starting postal code instead.')
      setOrigin(null)
      onDeviceLocation(null)
      setStartingPoint('')
      return
    }
    onDeviceLocation(location)
    setOrigin(location); setStartingPoint('Your current location')
  }

  async function plan() {
    invalidate()
    const request = ++sequence.current
    const abort = new AbortController()
    controller.current = abort
    setBusy(true)
    try {
      let start = origin
      if (!start) {
        const postalCode = startingPoint.trim()
        if (!/^\d{6}$/.test(postalCode)) throw new Error('Enter a six digit Singapore postal code.')
        try { start = await lookupPostalCode(postalCode, AbortSignal.any([abort.signal, AbortSignal.timeout(10000)])) } catch {
          throw new Error('Starting postal code could not be checked. Try again or use your current location.')
        }
        if (!start) throw new Error('Postal code not found. Check the code and try again.')
      }
      if (!isRouteLocation(start)) throw new Error('Choose your starting point first.')
      if (sequence.current !== request) return
      setOrigin(start)
      const result = await getDirections({ start, end: mapEnd, mode })
      if (sequence.current !== request) return
      setRoute(result)
    } catch (failure) {
      if (sequence.current === request) setError(failure instanceof Error ? failure.message : 'Directions could not be loaded. Please try again.')
    } finally {
      if (sequence.current === request) setBusy(false)
    }
  }

  return <div ref={dialog} className={`directions-overlay${fullMap ? ' directions-map-full' : ''}`} role="dialog" aria-modal="true" aria-labelledby="route-title" tabIndex={-1}>
    <header className="route-header" hidden={fullMap}>
      <button className="route-icon-button" type="button" aria-label="Back to location" onClick={onClose}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6" /></svg>
      </button>
      <div><p className="route-eyebrow">Directions · OneMap</p><h1 id="route-title">{destination.name}</h1></div>
    </header>
    <RouteMap deviceLocation={isRouteLocation(deviceLocation) ? deviceLocation : null} start={origin} end={mapEnd} route={route} step={selectedStep} expanded={fullMap} onExpand={() => setMapExpanded(true)} onCollapse={() => setMapExpanded(false)} />
    <section className={`route-sheet${collapsed ? ' route-sheet-collapsed' : ''}${dragOffset ? ' route-sheet-dragging' : ''}`} hidden={fullMap} aria-label="Journey planner"
      style={{ '--route-drag-offset': `${dragOffset}px` } as CSSProperties}>
      <button type="button" className="route-sheet-handle" aria-label={collapsed ? 'Show journey planner' : 'Hide journey planner'} aria-expanded={!collapsed} aria-controls="route-sheet-content"
        onClick={(event) => {
          if (ignoreClick.current && event.detail > 0) { ignoreClick.current = false; return }
          ignoreClick.current = false
          setCollapsed(!collapsed)
        }}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return
          ignoreClick.current = false
          drag.current = { pointerId: event.pointerId, y: event.clientY, delta: 0 }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={(event) => {
          if (drag.current?.pointerId !== event.pointerId) return
          const delta = event.clientY - drag.current.y
          drag.current.delta = delta
          setDragOffset(collapsed ? Math.min(0, delta) : Math.max(0, delta))
        }}
        onPointerUp={(event) => {
          if (drag.current?.pointerId !== event.pointerId) return
          const delta = drag.current.delta
          ignoreClick.current = Math.abs(delta) > 8
          if (Math.abs(delta) >= 48) setCollapsed(delta > 0)
          drag.current = null
          setDragOffset(0)
          event.currentTarget.releasePointerCapture(event.pointerId)
        }}
        onPointerCancel={() => { drag.current = null; setDragOffset(0); ignoreClick.current = false }}
        onLostPointerCapture={() => { drag.current = null; setDragOffset(0) }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={collapsed ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} /></svg>
      </button>
      <div className="route-sheet-content" id="route-sheet-content" ref={sheetContent} hidden={collapsed && !dragOffset} inert={collapsed}>
        <h2 className="route-sheet-title">{route ? 'Your journey' : 'Plan your journey'}</h2>
        {route ? <div className="route-summary" ref={routeSummary} tabIndex={-1} role="status"><strong>{Math.max(1, Math.ceil(route.duration / 60))} min</strong><span>{formatDistance(route.distance)} · {MODES.find((item) => item.value === mode)?.label}</span></div> : null}
        <form onSubmit={(event) => { event.preventDefault(); void plan() }}>
          <div className="route-stops">
            <div><span className="route-stop-letter">A</span><div className="route-start-field">
              <label htmlFor="route-start">Starting point</label>
              <div className="route-start-input">
                <input id="route-start" autoComplete="off" inputMode={origin ? 'text' : 'numeric'} placeholder="Enter starting postal code" value={startingPoint}
                  onFocus={(event) => event.currentTarget.select()}
                  onChange={(event) => { invalidate(); setStartingPoint(event.target.value); setOrigin(null) }} />
                <button type="button" className="route-locate" aria-label="Use my location" onClick={() => void locate()} disabled={busy}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3" /></svg>
                </button>
              </div>
            </div></div>
            <div><span className="route-stop-letter route-stop-destination">B</span><div className="route-start-field">
              <label htmlFor="route-destination">Destination</label>
              <input id="route-destination" value={destination.name} readOnly aria-describedby="route-destination-address" />
              <p id="route-destination-address">{destination.address || (destination.postalCode ? `Singapore ${destination.postalCode}` : 'Selected map location')}</p>
            </div></div>
          </div>
          <div className="route-modes" role="group" aria-label="Travel mode">{MODES.map((item) => <button type="button" key={item.value} aria-pressed={mode === item.value} onClick={() => { invalidate(); setMode(item.value) }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={item.path} /></svg>{item.label}
          </button>)}</div>
          {error ? <p className="route-error" role="alert">{error}</p> : null}
          <button className="search-button route-submit" type="submit" disabled={busy} aria-busy={busy}>{busy ? 'Finding your route…' : error ? 'Try again' : route ? 'Refresh route' : 'Get directions'}</button>
          <p className="route-privacy">Starting point is sent to OneMap to calculate this journey.</p>
        </form>
        {route ? <section className="route-result" aria-label="Route directions">
          <p className="route-advice">Route preview, not live navigation. Follow local signs and check conditions before travelling.</p>
          <h3>Step by step</h3>
          <ol className="route-steps">{route.steps.map((step, index) => <li key={index}><button type="button" aria-pressed={selectedStep === index} onClick={() => setSelectedStep(selectedStep === index ? null : index)}><span className="route-step-number">{index + 1}</span><span>{step.instruction}<small>{formatDistance(step.distance)}</small></span></button></li>)}</ol>
          <p className="route-credit">Routing by <a href="https://www.onemap.gov.sg/" target="_blank" rel="noopener noreferrer">OneMap, Singapore Land Authority</a>. Estimates may vary.</p>
        </section> : <p className="route-advice">Choose a starting point and travel mode. Your route and written directions will appear here.</p>}
      </div>
    </section>
  </div>
}
