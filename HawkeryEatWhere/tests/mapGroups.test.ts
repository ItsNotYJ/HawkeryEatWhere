import { expect, test } from 'vitest'
import { groupMapLocations } from '../src/features/search/logic/mapGroups'
import type { CentreRecord } from '../src/lib/centreData/models'

const centre: CentreRecord = { id: 'one', name: 'One', address: null, postalCode: null, latitude: 1.3, longitude: 103.8, centreType: 'supermarket', stallCount: null, status: null, photoUrl: null }

test('dense locations become bounded groups without losing any visible records', () => {
  const locations = Array.from({ length: 12000 }, (_, index) => ({ ...centre, id: String(index), latitude: 1.3 + (index % 100) / 1000, longitude: 103.8 + Math.floor(index / 100) / 1000 }))
  const groups = groupMapLocations(locations, (row) => ({ x: (row.latitude - 1.3) * 3000, y: (row.longitude - 103.8) * 3000 }), (row) => Number(row.id) % 2 === 0)
  expect(groups.length).toBeLessThan(60)
  expect(groups.flatMap((group) => group.locations)).toHaveLength(6000)
  expect(new Set(groups.flatMap((group) => group.locations.map((row) => row.id))).size).toBe(6000)
  expect(groupMapLocations(locations, (row) => ({ x: row.latitude * 1000000, y: row.longitude * 1000000 }), () => true).length).toBeGreaterThan(groups.length)
})

test('colocated locations keep distinct IDs and an accurate group position', () => {
  const groups = groupMapLocations([centre, { ...centre, id: 'two' }], () => ({ x: 1, y: 1 }), () => true)
  expect(groups).toHaveLength(1)
  expect(groups[0]).toMatchObject({ latitude: 1.3, longitude: 103.8 })
  expect(groups[0].locations.map((row) => row.id)).toEqual(['one', 'two'])
})
