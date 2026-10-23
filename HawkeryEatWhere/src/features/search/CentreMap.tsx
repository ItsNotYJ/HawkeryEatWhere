// The Leaflet map behind search controls.
// It draws only the set it is given and reports a marker selection, so every decision
// about which centres to show stays in the pure logic and in SearchScreen.
import { useEffect, useRef, useState } from 'react'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { CentreRecord } from '../../lib/centreData/models'
import { distanceMeters, type Coordinates } from './logic/distance'

// The MapTiler key is a frontend key restricted to authorised origins.
// A missing key leaves markers available without background tiles.
const MAPTILER_KEY: string | undefined = import.meta.env.VITE_MAPTILER_KEY
const ATTRIBUTION =
  '&copy; <a href="https://www.maptiler.com/">MapTiler</a> &copy; ' +
  '<a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

export type CentreMapProps = {
  centres: CentreRecord[]
  origin: Coordinates
  deviceLocation?: Coordinates | null
  selectedCentreId: string | null
  onDeselect: () => void
  onSelect: (centreId: string) => void
  onOpen: (centreId: string) => void
  favouriteIds: Set<string>
  favouritePendingId: string | null
  favouriteError: string | null
  onToggleFavourite: (centre: CentreRecord) => void
  onDirections: (centre: CentreRecord) => void
}

function CentreMap({ centres, origin, deviceLocation, selectedCentreId, onDeselect, onSelect, onOpen, favouriteIds, favouritePendingId, favouriteError, onToggleFavourite, onDirections }: CentreMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const focusedPin = useRef<{ id: string; location: L.LatLngExpression; zoom: number } | null>(null)
  const [tilesUnavailable, setTilesUnavailable] = useState(!MAPTILER_KEY)

  // Create the map once. The view is set by the recentre effect below, so this effect
  // does not depend on the origin and never rebuilds the Leaflet instance.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const map = L.map(container, { zoomControl: false })
    if (MAPTILER_KEY) {
      const tiles = L.tileLayer(
        `https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=${MAPTILER_KEY}`,
        { maxZoom: 19, attribution: ATTRIBUTION },
      )

      tiles.on('tileerror', () => setTilesUnavailable(true))
      tiles.addTo(map)
    }
    map.invalidateSize()
    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [])

  // Keep the chosen search location at the map centre when its origin changes.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    focusedPin.current = null
    map.setView([origin.latitude, origin.longitude], 12)
  }, [origin.latitude, origin.longitude])

  useEffect(() => {
    const map = mapRef.current
    const centre = centres.find((item) => item.id === selectedCentreId)
    if (!map) return
    const options = {
      animate: !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
      duration: 0.45,
    }
    if (!centre) {
      if (focusedPin.current) {
        map.flyTo(focusedPin.current.location, focusedPin.current.zoom, options)
        focusedPin.current = null
      }
      return
    }
    if (focusedPin.current?.id !== centre.id) {
      focusedPin.current = {
        id: centre.id,
        location: [centre.latitude, centre.longitude],
        zoom: focusedPin.current?.zoom ?? Math.min(map.getZoom(), 15),
      }
    }
    const zoom = Math.max(map.getZoom(), 16)
    const point = map.project([centre.latitude, centre.longitude], zoom)
    // Place the pin below centre so its details have room above it.
    const focus = map.unproject(point.subtract([0, map.getSize().y / 6]), zoom)
    map.flyTo(focus, zoom, options)
  }, [centres, selectedCentreId])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    map.on('click', onDeselect)
    return () => { map.off('click', onDeselect) }
  }, [onDeselect])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !deviceLocation) return
    const icon = L.divIcon({
      className: 'search-device-marker',
      html: '<span role="img" aria-label="Your location"></span>',
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    })
    const marker = L.marker([deviceLocation.latitude, deviceLocation.longitude], {
      icon, title: 'Your location', keyboard: false, interactive: false,
    }).addTo(map)
    return () => { marker.remove() }
  }, [deviceLocation])

  // Redraw markers for the current set and selection.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const layers = L.layerGroup().addTo(map)

    for (const centre of centres) {
      const selected = centre.id === selectedCentreId
      const icon = L.divIcon({
        className: `search-centre-marker${selected ? ' is-selected' : ''}`,
        html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13h16M5 13a7 7 0 0 0 14 0M8 17h8M9 10c-1-1 1-2 0-3m4 3c-1-1 1-2 0-3m4 3c-1-1 1-2 0-3"/></svg>',
        iconSize: [36, 36],
        iconAnchor: [18, 18],
        popupAnchor: [0, -16],
      })
      const marker = L.marker([centre.latitude, centre.longitude], { icon, title: centre.name })
        .on('click', () => onSelect(centre.id)).addTo(layers)

      if (selected) {
        const bubble = document.createElement('div')
        bubble.className = 'search-pin-bubble'
        const title = document.createElement('strong')
        title.textContent = centre.name
        const address = document.createElement('span')
        address.textContent = centre.address ?? 'Hawker centre'
        const meta = document.createElement('span')
        const distance = `Distance: ${(distanceMeters(origin, centre) / 1000).toFixed(1)} km`
        meta.textContent = centre.postalCode ? `S${centre.postalCode}, ${distance}` : distance
        const details = document.createElement('button')
        details.type = 'button'
        details.textContent = 'View Details'
        details.setAttribute('aria-label', `View Details for ${centre.name}`)
        details.addEventListener('click', () => onOpen(centre.id))
        const save = document.createElement('button')
        save.type = 'button'
        save.textContent = favouriteIds.has(centre.id) ? 'Remove favourite' : 'Save to Favourites'
        save.disabled = favouritePendingId === centre.id
        save.addEventListener('click', () => onToggleFavourite(centre))
        const directions = document.createElement('button')
        directions.type = 'button'
        directions.textContent = 'Directions'
        directions.setAttribute('aria-label', `Directions to ${centre.name}`)
        directions.addEventListener('click', () => onDirections(centre))
        const actions = document.createElement('div')
        actions.className = 'search-pin-actions'
        actions.append(details, save, directions)
        bubble.append(title, address, meta, actions)
        if (favouriteError) {
          const error = document.createElement('span')
          error.className = 'search-pin-error'
          error.setAttribute('role', 'status')
          error.textContent = favouriteError
          bubble.append(error)
        }
        marker.bindPopup(bubble, { closeButton: false, offset: [0, -8], maxWidth: 260, autoPan: false }).openPopup()
      }
    }

    return () => {
      layers.remove()
    }
  }, [centres, origin, selectedCentreId, onSelect, onOpen, favouriteIds, favouritePendingId, favouriteError, onToggleFavourite, onDirections])

  return (
    <div className="search-map-band">
      <div
        ref={containerRef}
        className="search-map"
        role="img"
        aria-label={`Map of ${centres.length} hawker centres near your search location`}
      />
      <button
        type="button"
        className="search-location-focus"
        aria-label="Focus on current location"
        title={deviceLocation ? 'Focus on current location' : 'Enable device location to focus the map'}
        disabled={!deviceLocation}
        onClick={() => {
          if (!deviceLocation || !mapRef.current) return
          focusedPin.current = null
          onDeselect()
          mapRef.current.flyTo([deviceLocation.latitude, deviceLocation.longitude], 16, {
            animate: !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
            duration: 0.45,
          })
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3" /></svg>
      </button>
      {tilesUnavailable ? (
        <p className="search-status search-map-status" role="status">
          {MAPTILER_KEY
            ? 'Map tiles could not load. Centre pins and results remain available.'
            : 'Map background needs a MapTiler key. Centre pins and results remain available.'}
        </p>
      ) : null}
    </div>
  )
}

export default CentreMap
