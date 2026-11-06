import { useCallback, useEffect, useRef, useState } from 'react'
import * as L from 'leaflet'
import { getCentreData } from '../../lib/centreData/provider'
import { loadGoWhere } from '../../lib/centreData/goWhere'
import type { CentreRecord } from '../../lib/centreData/models'
import { cachedDeviceLocation, requestDeviceLocation } from '../search/locationSession'
import { distanceMeters, type Coordinates } from '../search/logic/distance'
import { addDeviceLocationMarker } from '../search/deviceLocationMarker'
import { pinIcon } from '../search/mapPin'
import { constrainOneMapViewport, ATTRIBUTION, MAX_MAP_ZOOM, MIN_MAP_ZOOM, ONEMAP_BOUNDS, TILE_URL, TILE_OPTIONS } from '../search/mapTiles'
import '../search/search.css'

export default function NearbyMap({ onOpen }: { onOpen: (centreId?: string) => void }) {
  const [origin, setOrigin] = useState<Coordinates | null>(cachedDeviceLocation)
  const [locating, setLocating] = useState(false)
  const [locationMessage, setLocationMessage] = useState('Use your location to see hawker centres and supermarkets around you.')
  const [records, setRecords] = useState<CentreRecord[]>([])
  const [loading, setLoading] = useState(Boolean(origin))
  const [dataError, setDataError] = useState(false)
  const [tileError, setTileError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const action = useRef(onOpen)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => { action.current = onOpen }, [onOpen])

  const locate = useCallback(async (isActive: () => boolean = () => true) => {
    setLocating(true)
    const location = await requestDeviceLocation().catch(() => null)
    if (!isActive() || !mounted.current) return
    setLocating(false)
    if (location) { setLoading(true); setOrigin(location) }
    else setLocationMessage('Location is unavailable. Open Search to choose an area manually.')
  }, [])

  useEffect(() => {
    let active = true
    if (!cachedDeviceLocation() && navigator.permissions?.query) {
      void navigator.permissions.query({ name: 'geolocation' }).then(permission => {
        if (active && permission.state === 'granted') void locate(() => active)
      }).catch(() => {})
    }
    return () => { active = false }
  }, [locate])

  useEffect(() => {
    if (!origin) return
    const controller = new AbortController()
    void Promise.allSettled([getCentreData().fetchDiscoveryData(controller.signal), loadGoWhere(controller.signal)]).then(([centres, stores]) => {
      if (controller.signal.aborted) return
      const candidates = [
        ...(centres.status === 'fulfilled' ? centres.value.centres : []),
        ...(stores.status === 'fulfilled' ? stores.value.filter(record => record.centreType === 'supermarket') : []),
      ]
      setRecords(candidates.filter(record => distanceMeters(origin, record) <= 12000))
      setDataError(centres.status === 'rejected' || stores.status === 'rejected')
      setLoading(false)
    })
    return () => controller.abort()
  }, [origin, attempt])

  useEffect(() => {
    if (!container.current || !origin) return
    const instance = L.map(container.current, {
      zoomControl: true, scrollWheelZoom: false,
      maxBounds: ONEMAP_BOUNDS, maxBoundsViscosity: 1, minZoom: MIN_MAP_ZOOM, maxZoom: MAX_MAP_ZOOM,
    }).setView([origin.latitude, origin.longitude], 15)
    constrainOneMapViewport(instance)
    const tiles = L.tileLayer(TILE_URL, { ...TILE_OPTIONS, attribution: ATTRIBUTION, minZoom: MIN_MAP_ZOOM, maxZoom: MAX_MAP_ZOOM }).addTo(instance)
    const failedTiles = new Set<string>()
    const tileKey = (event: L.LeafletEvent) => {
      const coords = (event as L.TileEvent).coords
      return coords ? `${coords.z}/${coords.x}/${coords.y}` : 'unknown'
    }
    tiles.on('tileerror', event => { failedTiles.add(tileKey(event)); setTileError(true) })
    tiles.on('tileload tileunload', event => { failedTiles.delete(tileKey(event)); setTileError(failedTiles.size > 0) })
    instance.on('click', () => action.current())
    L.circle([origin.latitude, origin.longitude], { radius: 12000, color: '#2D6647', weight: 1, fillOpacity: 0.03, interactive: false }).addTo(instance)
    addDeviceLocationMarker(instance, origin)
    map.current = instance
    return () => { instance.remove(); map.current = null }
  }, [origin])

  useEffect(() => {
    if (!map.current) return
    const markers = records.map(record => {
      const marker = L.marker([record.latitude, record.longitude], { icon: pinIcon(record), title: record.name, bubblingMouseEvents: false }).addTo(map.current!)
      marker.on('click', () => action.current(record.id))
      return marker
    })
    return () => { markers.forEach(marker => marker.remove()) }
  }, [records, origin])

  return <section className="home-nearby" aria-labelledby="home-nearby-title">
    <div className="home-section-heading"><h2 id="home-nearby-title">Around you</h2><button type="button" onClick={() => onOpen()}>Open map</button></div>
    {origin ? <>
      <div className="home-nearby-map"><div ref={container} role="region" aria-label="Nearby hawker centres and supermarkets around your location" /></div>
      <p className="home-section-note" role="status">{loading ? 'Loading nearby places…' : dataError ? 'Some nearby places could not be loaded.' : records.length ? 'Hawker centres and supermarkets within 12 km. Tap a pin to explore.' : 'No listed hawker centres or supermarkets found within 12 km.'}</p>
      {tileError && <p className="home-section-note" role="status">Map tiles are unavailable. Open Search to explore nearby places.</p>}
      {dataError && <button className="home-retry" type="button" onClick={() => { setLoading(true); setAttempt(value => value + 1) }}>Reload nearby places</button>}
    </> : <div className="home-nearby-location"><p role="status">{locating ? 'Finding your location…' : locationMessage}</p><button type="button" disabled={locating} onClick={() => void locate()}>Use my location</button></div>}
  </section>
}
