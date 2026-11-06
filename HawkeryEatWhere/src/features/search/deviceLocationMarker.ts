import * as L from 'leaflet'
import type { Coordinates } from './logic/distance'
import './deviceLocationMarker.css'
import { attachDeviceHeading } from './deviceHeading'

// Share the golden device marker and its topmost pane across discovery and directions maps.
export function addDeviceLocationMarker(map: L.Map, location: Coordinates): L.Marker {
  const pane = map.getPane('deviceLocation') ?? map.createPane('deviceLocation')
  pane.style.zIndex = '750'
  pane.style.pointerEvents = 'none'
  const icon = L.divIcon({
    className: 'search-device-marker',
    html: '<span role="img" aria-label="Your location"></span>',
    iconSize: [20, 20], iconAnchor: [10, 10],
  })
  const marker = L.marker([location.latitude, location.longitude], {
    icon, title: 'Your location', keyboard: false, interactive: false, pane: 'deviceLocation', zIndexOffset: 10000,
  }).addTo(map)
  attachDeviceHeading(map, marker)
  return marker
}
