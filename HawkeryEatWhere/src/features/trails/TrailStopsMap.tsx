// Leaflet map of resolved trail stop centres. It only draws the points it is given,
// so centre lookup and completion rules stay in TrailDetails and the pure helpers.
// Leaflet sizing, route changes and geometry are covered by focused map tests.
import { useEffect, useMemo, useRef, useState } from 'react'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { DirectionsRoute, RouteMode } from '../../lib/routing'
import { getDirections } from '../search/directions'
import { ATTRIBUTION, MAX_MAP_ZOOM, MIN_MAP_ZOOM, ONEMAP_BOUNDS, TILE_URL } from '../search/mapTiles'

export type StopPoint = { stopId: string, order: number, name: string, latitude: number, longitude: number }
const MODES: { value: RouteMode; label: string }[] = [
  { value: 'walk', label: 'Walking' }, { value: 'pt', label: 'Public transport' }, { value: 'drive', label: 'Car' },
]
type Routes = { mode: RouteMode; state: 'loading' | 'ready'; legs: (DirectionsRoute | null)[] }

function TrailStopsMap({ points, completedStopIds }: { points: StopPoint[]; completedStopIds?: readonly string[] }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const fitRef = useRef<(() => void) | null>(null)
  const [tilesFailed, setTilesFailed] = useState(false)
  const [mode, setMode] = useState<RouteMode>('walk')
  const [attempt, setAttempt] = useState(0)
  const [routes, setRoutes] = useState<Routes>({ mode: 'walk', state: 'loading', legs: [] })
  const visibleRoutes = useMemo(() => routes.mode === mode ? routes.legs : [], [routes, mode])
  const loading = points.length > 1 && (routes.mode !== mode || routes.state === 'loading')
  const failedLegs = visibleRoutes.filter(leg => leg === null).length

  useEffect(() => {
    let active = true
    if (points.length < 2) return
    void Promise.allSettled(points.slice(1).map((point, index) => getDirections({ start: { latitude: points[index].latitude, longitude: points[index].longitude }, end: { latitude: point.latitude, longitude: point.longitude }, mode }))).then(results => {
      if (active) setRoutes({ mode, state: 'ready', legs: results.map(result => result.status === 'fulfilled' ? result.value : null) })
    })
    return () => { active = false }
  }, [points, mode, attempt])

  useEffect(() => {
    const container = containerRef.current
    if (!container || points.length === 0) return
    const map = L.map(container, { minZoom: MIN_MAP_ZOOM, maxZoom: MAX_MAP_ZOOM, maxBounds: ONEMAP_BOUNDS, maxBoundsViscosity: 1, scrollWheelZoom: false, attributionControl: false })
    mapRef.current = map
    const tiles = L.tileLayer(TILE_URL, { minZoom: MIN_MAP_ZOOM, maxZoom: MAX_MAP_ZOOM, maxNativeZoom: MAX_MAP_ZOOM }).addTo(map)
    const failed = new Set<string>()
    const key = (event: L.TileEvent) => `${event.coords.z}/${event.coords.x}/${event.coords.y}`
    tiles.on('tileerror', (event: L.TileErrorEvent) => { failed.add(key(event)); setTilesFailed(true) })
    tiles.on('tileload tileunload', (event: L.LeafletEvent) => { failed.delete(key(event as L.TileEvent)); setTilesFailed(failed.size > 0) })
    // The map mounts before its modal opens. Refit only after it has a real size, and on later resizes.
    const resize = () => { map.invalidateSize({ pan: false }); if (container.clientWidth && container.clientHeight) fitRef.current?.() }
    const observer = new ResizeObserver(resize)
    observer.observe(container)
    const frame = requestAnimationFrame(resize)
    return () => { cancelAnimationFrame(frame); observer.disconnect(); map.remove(); mapRef.current = null }
  }, [points])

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
    }
    // Numbered pins follow stop order. Completed stops add a tick so state is not colour alone.
    for (const point of points) {
      const done = completedStopIds?.includes(point.stopId) ?? false
      L.marker([point.latitude, point.longitude], {
        title: `Stop ${point.order}, ${point.name}, ${done ? 'completed' : 'not completed'}`,
        icon: L.divIcon({
          className: 'trails-map-pin',
          html: `<span class="trails-checkpoint" data-stop="${point.order}">${point.order}${done ? '<small>✓</small>' : ''}</span>`,
          iconSize: [32, 32], iconAnchor: [16, 16],
        }),
      }).addTo(layers)
    }
    const bounds = L.latLngBounds(points.map(point => [point.latitude, point.longitude]))
    for (const leg of visibleRoutes) if (leg) bounds.extend(L.latLngBounds(leg.points))
    fitRef.current = () => map.fitBounds(bounds.pad(0.2), { padding: [32, 32], maxZoom: 14, animate: false })
    if (containerRef.current?.clientWidth && containerRef.current.clientHeight) { map.invalidateSize({ pan: false }); fitRef.current() }
    return () => { layers.remove(); fitRef.current = null }
  }, [points, completedStopIds, visibleRoutes])

  if (points.length === 0) return null
  return (
    <div className="trails-map-wrap">
      {points.length > 1 && <div className="trails-route-modes" role="group" aria-label="Trail travel mode">
        {MODES.map(item => <button key={item.value} type="button" aria-pressed={mode === item.value} onClick={() => { if (mode !== item.value) { setRoutes({ mode: item.value, state: 'loading', legs: [] }); setMode(item.value) } }}>{item.label}</button>)}
      </div>}
      <div ref={containerRef} className="trails-map" role="region" aria-label={`Map of ${points.length} trail stops`} />
      {/* Attribution is fixed application markup, never an upstream response. */}
      <div className="trails-map-credit" dangerouslySetInnerHTML={{ __html: ATTRIBUTION }} />
      {points.length === 1 && <p className="trails-note">One checkpoint. No route between stops is needed.</p>}
      {loading && <p className="trails-note" role="status">Loading OneMap route between checkpoints…</p>}
      {!loading && failedLegs > 0 && <div className="trails-route-error" role="status"><p>OneMap could not load {failedLegs} of {points.length - 1} route sections. Checkpoints remain visible.</p><button type="button" className="trails-secondary" onClick={() => { setRoutes({ mode, state: 'loading', legs: [] }); setAttempt(value => value + 1) }}>Retry route</button></div>}
      {!loading && failedLegs === 0 && points.length > 1 && <p className="trails-note">{(visibleRoutes.reduce((total, leg) => total + (leg?.distance ?? 0), 0) / 1000).toFixed(1)} km between checkpoints{mode === 'pt' ? '. Each section uses current public transport schedules.' : '.'}</p>}
      {tilesFailed && <p className="trails-note" role="status">The map is unavailable right now. The stop list below still shows every stop.</p>}
    </div>
  )
}

export default TrailStopsMap
