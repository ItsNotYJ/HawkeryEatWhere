import * as L from 'leaflet'
import { distanceMeters } from './logic/distance'

// Draw spaced chevrons in route order. Return the group so the owning route can remove every arrow together.
export function addRouteArrows(points: [number, number][], owner: L.LayerGroup): L.LayerGroup {
  const arrows = L.layerGroup().addTo(owner)
  let distanceToArrow: number | null = null
  for (let index = 1; index < points.length; index++) {
    const [latitude, longitude] = points[index - 1]
    const [nextLatitude, nextLongitude] = points[index]
    const length = distanceMeters({ latitude, longitude }, { latitude: nextLatitude, longitude: nextLongitude })
    if (!length) continue
    if (distanceToArrow === null) distanceToArrow = Math.min(175, length / 2)
    while (distanceToArrow <= length) {
      const fraction = distanceToArrow / length
      const angle = Math.atan2((nextLongitude - longitude) * Math.cos(latitude * Math.PI / 180), nextLatitude - latitude) * 180 / Math.PI
      L.marker([latitude + (nextLatitude - latitude) * fraction, longitude + (nextLongitude - longitude) * fraction], {
        interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'route-direction-arrow', iconSize: [18, 18], iconAnchor: [9, 9],
          html: `<svg viewBox="0 0 18 18" aria-hidden="true" style="transform:rotate(${angle}deg)"><path d="m4 12 5-6 5 6" fill="none" stroke="#FFFDF8" stroke-width="5"/><path d="m4 12 5-6 5 6" fill="none" stroke="#2D6647" stroke-width="2.5"/></svg>` }),
      }).addTo(arrows)
      distanceToArrow += 350
    }
    distanceToArrow -= length
  }
  return arrows
}
