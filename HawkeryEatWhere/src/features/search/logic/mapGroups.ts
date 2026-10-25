import type { CentreRecord } from '../../../lib/centreData/models'

export type MapGroup = { key: string; locations: CentreRecord[]; latitude: number; longitude: number }

// Group visible locations into stable screen sized cells. Every location remains reachable by zooming or the result list.
export function groupMapLocations(
  locations: CentreRecord[],
  project: (location: CentreRecord) => { x: number; y: number },
  visible: (location: CentreRecord) => boolean,
): MapGroup[] {
  const groups = new Map<string, MapGroup>()
  for (const location of locations) {
    if (!visible(location)) continue
    const point = project(location)
    const key = `${Math.floor(point.x / 52)}_${Math.floor(point.y / 52)}`
    const group = groups.get(key)
    if (group) {
      group.locations.push(location)
      group.latitude += location.latitude
      group.longitude += location.longitude
    } else groups.set(key, { key, locations: [location], latitude: location.latitude, longitude: location.longitude })
  }
  return [...groups.values()].map((group) => ({
    ...group, latitude: group.latitude / group.locations.length, longitude: group.longitude / group.locations.length,
  }))
}
