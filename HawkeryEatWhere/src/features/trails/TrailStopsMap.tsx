// Leaflet map of resolved trail stop centres. It only draws the points it is given,
// so centre lookup and completion rules stay in TrailDetails and the pure helpers.
// Leaflet sizing, route changes and geometry are covered by focused map tests.
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { DirectionsRoute, RouteMode } from '../../lib/routing'
import { getDirections } from '../search/directions'
import { addDeviceLocationMarker } from '../search/deviceLocationMarker'
import { cachedDeviceLocation, requestDeviceLocation } from '../search/locationSession'
import { addRouteArrows } from '../search/routeArrows'
import type { Coordinates } from '../search/logic/distance'
import { ATTRIBUTION, MAX_MAP_ZOOM, MIN_MAP_ZOOM, ONEMAP_BOUNDS, TILE_URL, TILE_OPTIONS } from '../search/mapTiles'

export type StopPoint = { stopId: string, order: number, name: string, latitude: number, longitude: number }
const MODES: { value: RouteMode; label: string }[] = [
  { value: 'walk', label: 'Walking' }, { value: 'pt', label: 'Public transport' }, { value: 'drive', label: 'Car' },
]
type Routes = { mode: RouteMode; state: 'loading' | 'ready'; legs: (DirectionsRoute | null)[] }

function TrailStopsMap({ points, completedStopIds }: { points: StopPoint[]; completedStopIds?: readonly string[] }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const wasExpanded = useRef(false)
  const [expanded, setExpanded] = useState(false)
  const [deviceLocation, setDeviceLocation] = useState<Coordinates | null>(cachedDeviceLocation)
  const [locating, setLocating] = useState(false)
  const [locationError, setLocationError] = useState('')
  const mapRef = useRef<L.Map | null>(null)
  const fitRef = useRef<(() => void) | null>(null)
  const fittedGeometry = useRef('')
  const needsFit = useRef(true)
  const hasPoints = points.length > 0
  const routeKey = points.map(point => `${point.latitude},${point.longitude}`).join('/')
  const [tilesFailed, setTilesFailed] = useState(false)
  const [mode, setMode] = useState<RouteMode>('walk')
  const [attempt, setAttempt] = useState(0)
  const [routes, setRoutes] = useState<Routes>({ mode: 'walk', state: 'loading', legs: [] })
  const visibleRoutes = useMemo(() => routes.mode === mode ? routes.legs : [], [routes, mode])
  const loading = points.length > 1 && (routes.mode !== mode || routes.state === 'loading')
  const failedLegs = visibleRoutes.filter(leg => leg === null).length

  const requestRoutes = useEffectEvent((travelMode: RouteMode) => Promise.allSettled(points.slice(1).map((point, index) => getDirections({
    start: { latitude: points[index].latitude, longitude: points[index].longitude },
    end: { latitude: point.latitude, longitude: point.longitude }, mode: travelMode,
  }))))

  useEffect(() => {
    let active = true
    if (!routeKey.includes('/')) return
    void requestRoutes(mode).then(results => {
      if (active) setRoutes({ mode, state: 'ready', legs: results.map(result => result.status === 'fulfilled' ? result.value : null) })
    })
    return () => { active = false }
  }, [routeKey, mode, attempt])

  useEffect(() => {
    const container = containerRef.current
    if (!container || !hasPoints) return
    const map = L.map(container, { minZoom: MIN_MAP_ZOOM, maxZoom: MAX_MAP_ZOOM, maxBounds: ONEMAP_BOUNDS, maxBoundsViscosity: 1, scrollWheelZoom: false, attributionControl: false, zoomSnap: 0.1, zoomDelta: 0.5 })
    mapRef.current = map
    fittedGeometry.current = ''
    needsFit.current = true
    const tiles = L.tileLayer(TILE_URL, { ...TILE_OPTIONS, minZoom: MIN_MAP_ZOOM, maxZoom: MAX_MAP_ZOOM, maxNativeZoom: MAX_MAP_ZOOM }).addTo(map)
    const failed = new Set<string>()
    const key = (event: L.TileEvent) => `${event.coords.z}/${event.coords.x}/${event.coords.y}`
    tiles.on('tileerror', (event: L.TileErrorEvent) => { failed.add(key(event)); setTilesFailed(true) })
    tiles.on('tileload tileunload', (event: L.LeafletEvent) => { failed.delete(key(event as L.TileEvent)); setTilesFailed(failed.size > 0) })
    // The map mounts before its modal opens. Fit once it has a real size and preserve later manual zoom.
    const resize = () => {
      map.invalidateSize({ pan: false })
      if (needsFit.current && container.clientWidth && container.clientHeight) { fitRef.current?.(); needsFit.current = false }
    }
    const observer = new ResizeObserver(resize)
    observer.observe(container)
    const frame = requestAnimationFrame(resize)
    return () => { cancelAnimationFrame(frame); observer.disconnect(); map.remove(); mapRef.current = null }
  }, [hasPoints])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !points.length) return
    const layers = L.layerGroup().addTo(map)
    const color = getComputedStyle(containerRef.current!).getPropertyValue('--color-pandan').trim()
    const paper = getComputedStyle(containerRef.current!).getPropertyValue('--color-paper').trim()
    for (const leg of visibleRoutes) {
      if (!leg) continue
      L.polyline(leg.points, { color: paper, weight: 7 }).addTo(layers)
      L.polyline(leg.points, { color, weight: 4 }).addTo(layers)
      addRouteArrows(leg.points, layers)
    }
    // Numbered pins follow stop order. Completed stops add a tick so state is not colour alone.
    for (const point of points) {
      const done = completedStopIds?.includes(point.stopId) ?? false
      L.marker([point.latitude, point.longitude], {
        title: `Stop ${point.order}, ${point.name}, ${done ? 'completed' : 'not completed'}`,
        icon: L.divIcon({
          className: 'trails-map-pin',
          html: `<span class="trails-checkpoint" data-stop="${point.order}">${point.order}${done ? '<small>✓</small>' : ''}</span>`,
          iconSize: [26, 26], iconAnchor: [13, 13],
        }),
      }).addTo(layers)
    }
    const bounds = L.latLngBounds(points.map(point => [point.latitude, point.longitude]))
    for (const leg of visibleRoutes) if (leg) bounds.extend(L.latLngBounds(leg.points))
    fitRef.current = () => map.fitBounds(bounds.pad(0.1), { padding: [28, 28], maxZoom: 16, animate: false })
    const geometry = JSON.stringify([routeKey, visibleRoutes.map(leg => leg?.points)])
    if (fittedGeometry.current !== geometry) { needsFit.current = true; fittedGeometry.current = geometry }
    if (needsFit.current && containerRef.current?.clientWidth && containerRef.current.clientHeight) {
      map.invalidateSize({ pan: false }); fitRef.current(); needsFit.current = false
    }
    return () => { layers.remove(); fitRef.current = null }
  }, [points, completedStopIds, visibleRoutes, routeKey])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !deviceLocation) return
    const marker = addDeviceLocationMarker(map, deviceLocation)
    return () => { marker.remove() }
  }, [deviceLocation, hasPoints])

  // Reuse known device coordinates without prompting. Ask automatically only when permission is already granted.
  useEffect(() => {
    let active = true
    if (!cachedDeviceLocation()) {
      void navigator.permissions?.query({ name: 'geolocation' }).then(async permission => {
        if (!active || permission.state !== 'granted') return
        const location = await requestDeviceLocation()
        if (active && location) setDeviceLocation(location)
      }).catch(() => {})
    }
    return () => { active = false }
  }, [])

  // Keep the same map and route mounted while switching between an inline dialog and a viewport sized modal.
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (expanded) { dialog.close(); dialog.showModal() }
    else if (wasExpanded.current) { dialog.close(); dialog.show() }
    else return
    wasExpanded.current = expanded
    dialog.querySelector<HTMLButtonElement>('.trails-map-expand')?.focus()
    const frame = requestAnimationFrame(() => { mapRef.current?.invalidateSize({ pan: false }); fitRef.current?.() })
    return () => cancelAnimationFrame(frame)
  }, [expanded])

  async function focusOnUser() {
    setLocating(true)
    setLocationError('')
    const location = await requestDeviceLocation().catch(() => null)
    const map = mapRef.current
    if (!map) return
    setLocating(false)
    if (!location) { setLocationError('Location is unavailable. Allow location access and try again.'); return }
    setDeviceLocation(location)
    map.flyTo([location.latitude, location.longitude], 16, {
      animate: !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, duration: 0.45,
    })
  }

  if (points.length === 0) return null
  return (
    <dialog open ref={dialogRef} className={`trails-map-wrap trails-map-dialog${expanded ? ' is-expanded' : ''}`}
      role={expanded ? 'dialog' : 'group'} aria-label="Trail route map" aria-modal={expanded || undefined}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); setExpanded(false) }}>
      {points.length > 1 && <div className="trails-route-modes" role="group" aria-label="Trail travel mode">
        {MODES.map(item => <button key={item.value} type="button" aria-pressed={mode === item.value} onClick={() => { if (mode !== item.value) { setRoutes({ mode: item.value, state: 'loading', legs: [] }); setMode(item.value) } }}>{item.label}</button>)}
      </div>}
      <div className="trails-map-frame">
        <div ref={containerRef} className="trails-map" role="region" aria-label={`Map of ${points.length} trail stops`} />
        <div className="trails-map-tools" role="group" aria-label="Trail map controls">
          <button type="button" className="trails-map-expand" aria-label={expanded ? 'Exit fullscreen trail map' : 'View trail map fullscreen'} aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={expanded ? 'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5' : 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5'} /></svg>
          </button>
          <button type="button" aria-label="Centre on my location" aria-busy={locating} disabled={locating} onClick={() => void focusOnUser()}>
            {locating ? <span className="trails-button-spinner" aria-hidden="true" /> : <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3" /></svg>}
          </button>
        </div>
      </div>
      {locationError && <p className="trails-note" role="status">{locationError}</p>}
      {/* Attribution is fixed application markup, never an upstream response. */}
      <div className="trails-map-credit" dangerouslySetInnerHTML={{ __html: ATTRIBUTION }} />
      {points.length === 1 && <p className="trails-note">One checkpoint. No route between stops is needed.</p>}
      {loading && <p className="trails-note" role="status">Loading OneMap route between checkpoints…</p>}
      {!loading && failedLegs > 0 && <div className="trails-route-error" role="status"><p>OneMap could not load {failedLegs} of {points.length - 1} route sections. Checkpoints remain visible.</p><button type="button" className="trails-secondary" onClick={() => { setRoutes({ mode, state: 'loading', legs: [] }); setAttempt(value => value + 1) }}>Retry route</button></div>}
      {!loading && failedLegs === 0 && points.length > 1 && <p className="trails-note">{(visibleRoutes.reduce((total, leg) => total + (leg?.distance ?? 0), 0) / 1000).toFixed(1)} km between checkpoints{mode === 'pt' ? '. Each section uses current public transport schedules.' : '.'}</p>}
      {tilesFailed && <p className="trails-note" role="status">The map is unavailable right now. The stop list below still shows every stop.</p>}
    </dialog>
  )
}

export default TrailStopsMap
