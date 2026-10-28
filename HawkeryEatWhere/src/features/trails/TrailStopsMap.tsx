// Leaflet map of resolved trail stop centres. It only draws the points it is given,
// so centre lookup and completion rules stay in TrailDetails and the pure helpers.
// ponytail: Leaflet DOM is not unit tested. The logic that feeds it is.
import { useEffect, useRef, useState } from 'react'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { ATTRIBUTION, MAX_MAP_ZOOM, TILE_URL } from '../search/mapTiles'

export type StopPoint = { stopId: string, order: number, name: string, latitude: number, longitude: number, done: boolean }

function TrailStopsMap({ points }: { points: StopPoint[] }) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [tilesFailed, setTilesFailed] = useState(false)

  useEffect(() => {
    const container = containerRef.current
    if (!container || points.length === 0) return
    const map = L.map(container, { maxZoom: MAX_MAP_ZOOM, scrollWheelZoom: false })
    const tiles = L.tileLayer(TILE_URL, { maxZoom: MAX_MAP_ZOOM, detectRetina: false, attribution: ATTRIBUTION })
    tiles.on('tileerror', () => setTilesFailed(true))
    tiles.addTo(map)

    // Numbered pins follow stop order. Completed stops add a tick so state is not colour alone.
    for (const point of points) {
      L.marker([point.latitude, point.longitude], {
        title: `Stop ${point.order}, ${point.name}, ${point.done ? 'completed' : 'not completed'}`,
        icon: L.divIcon({
          className: `trails-map-pin${point.done ? ' is-done' : ''}`,
          html: `<span>${point.done ? '✓' : point.order}</span>`,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        }),
      }).addTo(map)
    }
    map.fitBounds(L.latLngBounds(points.map((p) => [p.latitude, p.longitude])), { padding: [32, 32], maxZoom: 15 })
    return () => { map.remove() }
  }, [points])

  if (points.length === 0) return null
  return (
    <div className="trails-map-wrap">
      <div ref={containerRef} className="trails-map" role="img" aria-label={`Map of ${points.length} trail stops`} />
      {tilesFailed && (
        <p className="trails-note" role="status">The map is unavailable right now. The stop list below still shows every stop.</p>
      )}
    </div>
  )
}

export default TrailStopsMap
