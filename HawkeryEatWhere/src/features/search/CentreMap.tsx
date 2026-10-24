// The Leaflet map behind search controls.
// It draws only the set it is given and reports a marker selection, so every decision
// about which centres to show stays in the pure logic and in SearchScreen.
import { useEffect, useRef, useState } from 'react'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { CentreRecord } from '../../lib/centreData/models'
import { groupMapLocations } from './logic/mapGroups'
import { distanceMeters, type Coordinates } from './logic/distance'

import { addDeviceLocationMarker } from './deviceLocationMarker'
import { ATTRIBUTION, MAX_MAP_ZOOM, TILE_URL } from './mapTiles'

const PIN_PATHS = {
  hawker: '<path d="M4 13h16M5 13a7 7 0 0 0 14 0M8 17h8M9 10c-1-1 1-2 0-3m4 3c-1-1 1-2 0-3m4 3c-1-1 1-2 0-3"/>',
  budget: '<path d="M4 12h16M5 12a7 7 0 0 0 14 0M8 16h8M8 9l2-4m3 4 2-4"/><circle cx="18" cy="6" r="3"/>',
  supermarket: '<path d="M3 4h3l2 11h11l2-8H7M9 11h10"/><circle cx="10" cy="19" r="1"/><circle cx="18" cy="19" r="1"/>',
  merchant: '<path d="M4 10h16l-2-6H6l-2 6zm1 0v10h14V10M9 20v-6h6v6M4 10c0 3 4 3 4 0 0 3 4 3 4 0 0 3 4 3 4 0 0 3 4 3 4 0"/>',
}

function pinIcon(centre: CentreRecord, selected = false): L.DivIcon {
  const kind = centre.centreType === 'supermarket' ? 'supermarket' : centre.budgetMeal ? 'budget' : centre.source ? 'merchant' : 'hawker'
  return L.divIcon({
    className: `search-centre-marker search-pin-${kind}${selected ? ' is-selected' : ''}`,
    html: `<span class="search-pin-face"><svg viewBox="0 0 24 24" aria-hidden="true">${PIN_PATHS[kind]}</svg></span>`,
    iconSize: [44, 44], iconAnchor: [22, 22], popupAnchor: [0, -12],
  })
}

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
  const actionRef = useRef({ onSelect, onOpen, onToggleFavourite, onDirections })
  useEffect(() => { actionRef.current = { onSelect, onOpen, onToggleFavourite, onDirections } })
  const [tilesUnavailable, setTilesUnavailable] = useState(false)
  const [zoom, setZoom] = useState(12)

  // Create the map once. The view is set by the recentre effect below, so this effect
  // does not depend on the origin and never rebuilds the Leaflet instance.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const map = L.map(container, { zoomControl: false, minZoom: 11, maxZoom: MAX_MAP_ZOOM })
    const tiles = L.tileLayer(
      TILE_URL,
      { detectRetina: false, minZoom: 11, maxZoom: MAX_MAP_ZOOM, maxNativeZoom: MAX_MAP_ZOOM, attribution: ATTRIBUTION },
    )

    const failedTiles = new Set<string>()
    const tileKey = (event: L.LeafletEvent) => {
      const coords = (event as L.TileEvent).coords
      return coords ? `${coords.z}/${coords.x}/${coords.y}` : 'unknown'
    }
    tiles.on('tileerror', (event: L.TileErrorEvent) => {
      failedTiles.add(tileKey(event))
      setTilesUnavailable(true)
    })
    tiles.on('tileload tileunload', (event: L.LeafletEvent) => {
      failedTiles.delete(tileKey(event))
      setTilesUnavailable(failedTiles.size > 0)
    })
    tiles.addTo(map)
    map.invalidateSize()
    mapRef.current = map
    const updateZoom = () => setZoom(map.getZoom())
    map.on('zoomend', updateZoom)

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
    const zoom = Math.min(map.getMaxZoom(), Math.max(map.getZoom(), 16))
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
    const marker = addDeviceLocationMarker(map, deviceLocation)
    return () => { marker.remove() }
  }, [deviceLocation])

  // Keep visible marker groups across selection and callback changes. Only viewport or result changes regroup the map.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const markers = new Map<string, { marker: L.Marker; signature: string }>()
    function draw() {
      if (!map) return
      const size = map.getSize()
      const bounds = map.getBounds().pad(0.2)
      const groups = groupMapLocations(centres,
        (centre) => map.project([centre.latitude, centre.longitude]),
        (centre) => !size.x || !size.y || bounds.contains([centre.latitude, centre.longitude]),
      )
      const kept = new Set<string>()
      for (const group of groups) {
        const signature = group.locations.map((centre) => centre.id).join(',')
        kept.add(group.key)
        if (markers.get(group.key)?.signature === signature) continue
        markers.get(group.key)?.marker.remove()
        const single = group.locations.length === 1
        const marker = L.marker([group.latitude, group.longitude], {
          icon: single ? pinIcon(group.locations[0]) : L.divIcon({
            className: 'search-map-cluster', html: `<span>${group.locations.length}</span>`,
            iconSize: [44, 44], iconAnchor: [22, 22],
          }),
          title: single ? group.locations[0].name : `${group.locations.length} nearby locations. Zoom in to explore.`,
        }).addTo(map)
        marker.getElement()?.setAttribute('aria-label', marker.options.title ?? '')
        marker.on('click', () => {
          if (single) { actionRef.current.onSelect(group.locations[0].id); return }
          if (map.getZoom() < map.getMaxZoom()) {
            map.setView([group.latitude, group.longitude], Math.min(map.getMaxZoom(), map.getZoom() + 2))
            return
          }
          // Colocated stalls remain individually reachable when zoom cannot separate their pins.
          const choices = document.createElement('div')
          choices.className = 'search-cluster-choices'
          let page = 0
          function showChoices() {
            choices.replaceChildren()
            for (const centre of group.locations.slice(page * 40, (page + 1) * 40)) {
              const button = document.createElement('button')
              button.type = 'button'
              button.textContent = centre.name
              button.addEventListener('click', (event) => { event.stopPropagation(); actionRef.current.onSelect(centre.id) })
              choices.append(button)
            }
            if (group.locations.length > 40) {
              for (const [label, next] of [['Previous locations', page - 1], ['Next locations', page + 1]] as const) {
                const button = document.createElement('button')
                button.type = 'button'
                button.textContent = label
                button.disabled = next < 0 || next * 40 >= group.locations.length
                button.addEventListener('click', (event) => { event.stopPropagation(); page = next; showChoices() })
                choices.append(button)
              }
            }
          }
          showChoices()
          marker.bindPopup(choices, { maxWidth: 260 }).openPopup()
        })
        markers.set(group.key, { marker, signature })
      }
      for (const [key, entry] of markers) if (!kept.has(key)) { entry.marker.remove(); markers.delete(key) }
    }
    draw()
    map.on('moveend resize', draw)
    return () => {
      map.off('moveend resize', draw)
      for (const { marker } of markers.values()) marker.remove()
    }
  }, [centres])

  // Selection updates one pin and its summary without rebuilding the surrounding locations.
  useEffect(() => {
    const map = mapRef.current
    const centre = centres.find((item) => item.id === selectedCentreId)
    if (!map || !centre) return
    const marker = L.marker([centre.latitude, centre.longitude], {
      icon: pinIcon(centre, true), title: centre.name, zIndexOffset: 1000,
    }).addTo(map)
    const bubble = document.createElement('div')
    bubble.className = 'search-pin-bubble'
    const title = document.createElement('strong')
    title.textContent = centre.name
    const address = document.createElement('span')
    address.textContent = centre.address ?? centre.centreType
    const meta = document.createElement('span')
    const distance = `Distance: ${(distanceMeters(origin, centre) / 1000).toFixed(1)} km`
    meta.textContent = centre.postalCode ? `S${centre.postalCode}, ${distance}` : distance
    const details = document.createElement('button')
    details.type = 'button'
    details.textContent = 'View Details'
    details.setAttribute('aria-label', `View Details for ${centre.name}`)
    details.addEventListener('click', () => actionRef.current.onOpen(centre.id))
    const save = document.createElement('button')
    save.type = 'button'
    save.textContent = favouriteIds.has(centre.id) ? 'Remove favourite' : 'Save to Favourites'
    save.disabled = favouritePendingId === centre.id
    save.addEventListener('click', () => actionRef.current.onToggleFavourite(centre))
    const directions = document.createElement('button')
    directions.type = 'button'
    directions.textContent = 'Directions'
    directions.setAttribute('aria-label', `Directions to ${centre.name}`)
    directions.addEventListener('click', () => actionRef.current.onDirections(centre))
    const eligibility = document.createElement('div')
    eligibility.className = 'search-location-tags'
    if (centre.source) {
      const cdc = document.createElement('span')
      cdc.textContent = 'CDC accepted'
      eligibility.append(cdc)
      if (centre.budgetMeal) {
        const budget = document.createElement('span')
        budget.textContent = 'Budget meals'
        eligibility.append(budget)
      }
    }
    const actions = document.createElement('div')
    actions.className = 'search-pin-actions'
    actions.append(details, save, directions)
    bubble.append(title, eligibility, address, meta, actions)
    if (favouriteError) {
      const error = document.createElement('span')
      error.className = 'search-pin-error'
      error.setAttribute('role', 'status')
      error.textContent = favouriteError
      bubble.append(error)
    }
    marker.bindPopup(bubble, { closeButton: false, offset: [0, -8], maxWidth: 260, autoPan: false }).openPopup()
    return () => { marker.remove() }
  }, [centres, origin, selectedCentreId, favouriteIds, favouritePendingId, favouriteError])

  return (
    <div className="search-map-band">
      <div
        ref={containerRef}
        className="search-map"
        role="img"
        aria-label={`Map of ${centres.length} locations near your search location`}
      />
      <div className="search-map-tools" role="group" aria-label="Map controls">
        <button type="button" className="search-location-focus search-zoom-button" aria-label="Zoom in" disabled={zoom >= MAX_MAP_ZOOM} onClick={() => mapRef.current?.zoomIn()}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14" /></svg>
        </button>
        <button type="button" className="search-location-focus search-zoom-button" aria-label="Zoom out" disabled={zoom <= 11} onClick={() => mapRef.current?.zoomOut()}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
        </button>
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
      </div>
      {tilesUnavailable ? (
        <p className="search-status search-map-status" role="status">
          Map tiles could not load. Centre pins and results remain available.
        </p>
      ) : null}
    </div>
  )
}

export default CentreMap
