import { useEffect, useRef, useState } from 'react'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { DirectionsRoute } from '../../lib/routing'
import type { Coordinates } from './logic/distance'
import { addDeviceLocationMarker } from './deviceLocationMarker'
import { ATTRIBUTION, MAX_MAP_ZOOM, TILE_URL, TILE_OPTIONS } from './mapTiles'
import { addRouteArrows } from './routeArrows'

// Show a route preview with named endpoints, device position and selectable instructions.
export default function RouteMap({ start, end, route, step, deviceLocation, expanded, onExpand, onCollapse }: {
  start: Coordinates | null; end: Coordinates; route: DirectionsRoute | null; step: number | null
  deviceLocation: Coordinates | null
  expanded: boolean; onExpand: () => void; onCollapse: () => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const fitView = useRef<(() => void) | null>(null)
  const needsFit = useRef(true)
  const [tilesFailed, setTilesFailed] = useState(false)
  const startLatitude = start?.latitude
  const startLongitude = start?.longitude
  const endLatitude = end.latitude
  const endLongitude = end.longitude
  useEffect(() => {
    if (!container.current) return
    const map = L.map(container.current, { zoomControl: false, minZoom: 11, maxZoom: MAX_MAP_ZOOM })
    const tiles = L.tileLayer(TILE_URL, { ...TILE_OPTIONS, minZoom: 11, maxZoom: MAX_MAP_ZOOM, maxNativeZoom: MAX_MAP_ZOOM, attribution: ATTRIBUTION }).addTo(map)
    const failed = new Set<string>()
    const key = (event: L.TileEvent) => `${event.coords.z}/${event.coords.x}/${event.coords.y}`
    tiles.on('tileerror', (event: L.TileErrorEvent) => { failed.add(key(event)); setTilesFailed(true) })
    tiles.on('tileload tileunload', (event: L.LeafletEvent) => { failed.delete(key(event as L.TileEvent)); setTilesFailed(failed.size > 0) })
    L.control.zoom({ position: 'topright' }).addTo(map)
    mapRef.current = map
    const observer = new ResizeObserver(() => {
      map.invalidateSize({ pan: false })
      if (needsFit.current && container.current?.clientWidth && container.current.clientHeight) {
        fitView.current?.()
        needsFit.current = false
      }
    })
    observer.observe(container.current)
    return () => { observer.disconnect(); map.remove(); mapRef.current = null }
  }, [])
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const layers = L.layerGroup().addTo(map)
    const start = startLatitude === undefined || startLongitude === undefined ? null : { latitude: startLatitude, longitude: startLongitude }
    const end = { latitude: endLatitude, longitude: endLongitude }
    const endpoint = (point: Coordinates, label: string, kind: string) => {
      L.marker([point.latitude, point.longitude], { icon: L.divIcon({
        className: `route-endpoint route-endpoint-${kind}`, html: label, iconSize: [32, 32], iconAnchor: [16, 16],
      }), title: kind === 'start' ? 'Starting point' : 'Destination', keyboard: false }).addTo(layers)
    }
    if (route) {
      L.polyline(route.points, { color: '#FFFDF8', weight: 9 }).addTo(layers)
      L.polyline(route.points, { color: '#2D6647', weight: 5 }).addTo(layers)
      addRouteArrows(route.points, layers)
    }
    if (start) endpoint(start, 'A', 'start')
    endpoint(end, 'B', 'end')
    const bounds = route ? L.latLngBounds(route.points) : L.latLngBounds([[end.latitude, end.longitude], ...(start ? [[start.latitude, start.longitude] as [number, number]] : [])])
    fitView.current = () => map.fitBounds(bounds, { padding: [40, 40], maxZoom: 17, animate: false })
    fitView.current()
    needsFit.current = !(container.current?.clientWidth && container.current.clientHeight)
    return () => { layers.remove() }
  }, [startLatitude, startLongitude, endLatitude, endLongitude, route])
  useEffect(() => {
    const map = mapRef.current
    if (!map || !deviceLocation) return
    const marker = addDeviceLocationMarker(map, deviceLocation)
    return () => { marker.remove() }
  }, [deviceLocation])
  useEffect(() => {
    const location = step === null ? null : route?.steps[step]?.location
    if (!location || !mapRef.current) return
    const map = mapRef.current
    map.setView([location.latitude, location.longitude], 17, { animate: false })
    const highlight = L.circleMarker([location.latitude, location.longitude], { radius: 9, color: '#FFFDF8', weight: 3, fillColor: '#B93B2D', fillOpacity: 1 }).addTo(map)
    return () => { highlight.remove() }
  }, [step, route])
  return <div className="route-map-wrap">
    {route ? <button type="button" className="route-icon-button route-overview" aria-label={expanded ? 'Back to directions' : 'Enlarge route map'} onClick={expanded ? onCollapse : onExpand}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={expanded ? 'm14 6-6 6 6 6' : 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5'} /></svg>
    </button> : null}
    <button type="button" className="route-icon-button route-location-focus" aria-label="Focus on current location"
      title={deviceLocation ? 'Focus on current location' : 'Use my location to enable map centring'} disabled={!deviceLocation}
      onClick={() => {
        if (!deviceLocation) return
        mapRef.current?.flyTo([deviceLocation.latitude, deviceLocation.longitude], 16, {
          animate: !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, duration: 0.45,
        })
      }}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3" /></svg>
    </button>
    <div ref={container} className="route-map" role="region" aria-label={expanded ? 'OneMap route preview. Use Back to directions for written steps.' : 'OneMap route preview. Written directions are below.'} />
    {tilesFailed ? <p className="route-tile-error" role="status">{expanded ? 'Map tiles unavailable. Return to directions for written steps.' : 'Map tiles unavailable. Written directions remain below.'}</p> : null}
  </div>
}
