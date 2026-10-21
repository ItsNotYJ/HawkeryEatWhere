// The compact Leaflet map in the middle band.
// It draws only the set it is given and reports a marker selection, so every decision
// about which centres to show stays in the pure logic and in SearchScreen.
import { useEffect, useRef, useState } from 'react'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { CentreRecord } from '../../lib/centreData/models'
import type { Coordinates } from './logic/distance'

// The MapTiler key is a frontend key restricted to authorised origins.
// A missing key is handled exactly like a tile failure, so the list still works.
const MAPTILER_KEY: string | undefined = import.meta.env.VITE_MAPTILER_KEY
const ATTRIBUTION =
  '&copy; <a href="https://www.maptiler.com/">MapTiler</a> &copy; ' +
  '<a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

export type CentreMapProps = {
  centres: CentreRecord[]
  origin: Coordinates
  selectedCentreId: string | null
  onSelect: (centreId: string) => void
}

// Read a design token so marker colours stay in one place with the rest of the theme.
function tokenColour(element: HTMLElement, token: string, fallback: string): string {
  const value = getComputedStyle(element).getPropertyValue(token).trim()

  return value || fallback
}

function CentreMap({ centres, origin, selectedCentreId, onSelect }: CentreMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const [tilesUnavailable, setTilesUnavailable] = useState(!MAPTILER_KEY)

  // Create the map once. The view is set by the recentre effect below, so this effect
  // does not depend on the origin and never rebuilds the Leaflet instance.
  useEffect(() => {
    const container = containerRef.current
    if (!container || !MAPTILER_KEY) return

    const map = L.map(container)
    const tiles = L.tileLayer(
      `https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=${MAPTILER_KEY}`,
      { maxZoom: 19, attribution: ATTRIBUTION },
    )

    tiles.on('tileerror', () => setTilesUnavailable(true))
    tiles.addTo(map)
    map.invalidateSize()
    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [])

  // Frame the search location together with every marker, so the map never opens on an
  // area with no centre in view. With a single point it shows a readable street zoom.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const points: L.LatLngExpression[] = [
      [origin.latitude, origin.longitude],
      ...centres.map((centre): [number, number] => [centre.latitude, centre.longitude]),
    ]

    if (points.length === 1) {
      map.setView(points[0], 15)
      return
    }

    map.fitBounds(L.latLngBounds(points), { padding: [28, 28], maxZoom: 15 })
  }, [centres, origin.latitude, origin.longitude])

  // Redraw markers for the current set and selection.
  useEffect(() => {
    const map = mapRef.current
    const container = containerRef.current
    if (!map || !container) return

    const pandan = tokenColour(container, '--color-pandan', '#2d6647')
    const chilli = tokenColour(container, '--color-chilli', '#b93b2d')
    const layers = L.layerGroup().addTo(map)

    for (const centre of centres) {
      const selected = centre.id === selectedCentreId
      L.circleMarker([centre.latitude, centre.longitude], {
        radius: selected ? 11 : 8,
        color: selected ? pandan : chilli,
        weight: selected ? 4 : 2,
        fillColor: selected ? pandan : chilli,
        fillOpacity: 0.85,
      })
        .on('click', () => onSelect(centre.id))
        .addTo(layers)
    }

    return () => {
      layers.remove()
    }
  }, [centres, selectedCentreId, onSelect])

  return (
    <div className="search-map-band">
      <div
        ref={containerRef}
        className="search-map"
        role="img"
        aria-label={`Map of ${centres.length} hawker centres near your search location`}
      />
      {tilesUnavailable ? (
        <p className="search-status search-map-status" role="status">
          The base map is unavailable. Centre details stay available in the list.
        </p>
      ) : null}
    </div>
  )
}

export default CentreMap
