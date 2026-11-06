import type { Map } from 'leaflet'

// OneMap basemap tiles need no token. Keep the required logo and attribution visible.
// Map extent and minimum zoom published in OneMap's Default XYZ example.
// https://www.onemap.gov.sg/docs/maps/index.html
export const MIN_MAP_ZOOM = 11
export const ONEMAP_BOUNDS: [[number, number], [number, number]] = [[1.144, 103.535], [1.494, 104.502]]
export const MAX_MAP_ZOOM = 18
export const ATTRIBUTION =
  '<img src="https://www.onemap.gov.sg/web-assets/images/logo/om_logo.png" style="height:20px;width:20px;" alt="OneMap logo" />&nbsp;' +
  '<a href="https://www.onemap.gov.sg/" target="_blank" rel="noopener noreferrer">OneMap</a>&nbsp;&copy;&nbsp;contributors&nbsp;|&nbsp;' +
  '<a href="https://www.sla.gov.sg/" target="_blank" rel="noopener noreferrer">Singapore Land Authority</a>'

export const TILE_URL = 'https://www.onemap.gov.sg/maps/tiles/Default/{z}/{x}/{y}.png'

// Keep loaded tiles during gestures and request the final zoom level after the gesture ends.
export const TILE_OPTIONS = { updateWhenIdle: true, updateWhenZooming: false, keepBuffer: 4 }

/** Keep the viewport inside OneMap's documented map extent, including after resize.
 * The minimum zoom grows on large displays; no requests or location data are stored.
 */
export function constrainOneMapViewport(map: Map): void {
  const update = () => map.setMinZoom(Math.min(MAX_MAP_ZOOM, Math.max(MIN_MAP_ZOOM, map.getBoundsZoom(ONEMAP_BOUNDS, true))))
  update()
  map.on('resize', update)
}
