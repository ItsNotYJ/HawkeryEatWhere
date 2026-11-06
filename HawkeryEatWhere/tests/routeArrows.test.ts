// @vitest-environment happy-dom
import { expect, test } from 'vitest'
import * as L from 'leaflet'
import { addRouteArrows } from '../src/features/search/routeArrows'

test('route arrows follow ordered geometry and ignore empty or duplicate segments', () => {
  const owner = L.layerGroup()
  expect(addRouteArrows([], owner).getLayers()).toHaveLength(0)
  expect(addRouteArrows([[1.3, 103.8], [1.3, 103.8]], owner).getLayers()).toHaveLength(0)
  for (const [end, angle] of [
    [[1.301, 103.8], 0], [[1.3, 103.801], 90], [[1.299, 103.8], 180], [[1.3, 103.799], -90],
  ] as const) {
    const group = addRouteArrows([[1.3, 103.8], [...end]], owner)
    const marker = group.getLayers()[0] as L.Marker
    expect((marker.options.icon as L.DivIcon).options.html).toContain(`rotate(${angle}deg)`)
    expect(marker.options.interactive).toBe(false)
    expect(marker.getLatLng()).toEqual(L.latLng((1.3 + end[0]) / 2, (103.8 + end[1]) / 2))
  }
  expect(owner.getLayers()).toHaveLength(6)
})


test('long sections have repeated direction arrows rather than only one at the midpoint', () => {
  const group = addRouteArrows([[1.3, 103.8], [1.32, 103.8]], L.layerGroup())
  const arrows = group.getLayers() as L.Marker[]
  expect(arrows.length).toBeGreaterThan(5)
  expect(arrows.every(marker => marker.getLatLng().lat > 1.3 && marker.getLatLng().lat < 1.32)).toBe(true)
})
