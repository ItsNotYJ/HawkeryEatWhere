// A small fixed stand in for the Centre Data Endpoint, so Search and Home run and are
// testable before that endpoint is deployed. It covers the states the screen must show:
// closed today, closing soon, open, unknown closure information, a partial closure
// period, and a centre with optional details absent.
import type { CentreDataModule, DiscoveryData } from './centreData'
import type { CentreRecord, ClosureRecord, DatasetSource } from './models'
import { addDaysIso, todayIso } from '../dates'

const today = todayIso()
const centres: CentreRecord[] = [
  {
    id: 'nea_1',
    name: 'Amoy Street Food Centre',
    address: '7 Maxwell Road, Singapore 069111',
    postalCode: '069111',
    latitude: 1.2799,
    longitude: 103.8469,
    centreType: 'hawker centre',
    stallCount: 132,
    status: 'Existing',
    photoUrl: null,
  },
  {
    id: 'nea_2',
    name: 'Maxwell Food Centre',
    address: '1 Kadayanallur Street, Singapore 069184',
    postalCode: '069184',
    latitude: 1.2803,
    longitude: 103.8449,
    centreType: 'hawker centre',
    stallCount: 101,
    status: 'Existing',
    photoUrl: null,
  },
  {
    id: 'nea_3',
    name: 'Old Airport Road Food Centre',
    address: '51 Old Airport Road, Singapore 390051',
    postalCode: '390051',
    latitude: 1.3082,
    longitude: 103.8858,
    centreType: 'hawker centre',
    stallCount: 168,
    status: 'Existing',
    photoUrl: null,
  },
  {
    id: 'nea_4',
    name: 'Tekka Centre',
    address: '665 Buffalo Road, Singapore 210665',
    postalCode: '210665',
    latitude: 1.306,
    longitude: 103.8494,
    centreType: 'hawker centre',
    stallCount: 120,
    status: 'Existing',
    photoUrl: null,
  },
  {
    id: 'nea_5',
    name: 'Chomp Chomp Food Centre',
    address: null,
    postalCode: '557269',
    latitude: 1.3644,
    longitude: 103.8668,
    centreType: 'hawker centre',
    stallCount: null,
    status: 'Existing',
    photoUrl: null,
  },
  {
    id: 'nea_6',
    name: 'East Coast Lagoon Food Village',
    address: '1220 East Coast Parkway, Singapore 468960',
    postalCode: '468960',
    latitude: 1.307,
    longitude: 103.934,
    centreType: 'hawker centre',
    stallCount: 66,
    status: 'Existing',
    photoUrl: null,
  },
]

// Dates move with the calendar so the demonstrated states stay meaningful any day.
const closures = new Map<string, ClosureRecord>([
  [
    'nea_1',
    {
      name: 'Amoy Street Food Centre',
      address: '7 Maxwell Road, Singapore 069111',
      postalCode: '069111',
      periods: [
        { id: 'stub_1', startDate: today, endDate: addDaysIso(today, 2), reason: 'cleaning', remarks: null },
      ],
      hasUnconfirmedDates: false,
    },
  ],
  [
    'nea_2',
    {
      name: 'Maxwell Food Centre',
      address: '1 Kadayanallur Street, Singapore 069184',
      postalCode: '069184',
      periods: [
        {
          id: 'stub_2',
          startDate: addDaysIso(today, 3),
          endDate: addDaysIso(today, 4),
          reason: 'cleaning',
          remarks: null,
        },
      ],
      hasUnconfirmedDates: false,
    },
  ],
  [
    'nea_6',
    {
      name: 'East Coast Lagoon Food Village',
      address: '1220 East Coast Parkway, Singapore 468960',
      postalCode: '468960',
      periods: [
        { id: 'stub_3', startDate: addDaysIso(today, -1), endDate: null, reason: 'otherWorks', remarks: null },
      ],
      hasUnconfirmedDates: true,
    },
  ],
])

const fetchedAt = new Date().toISOString()
const lastUpdatedAt = new Date(Date.now() - 30 * 60 * 1000).toISOString()
const centresSource: DatasetSource = {
  datasetId: 'stub_centres',
  url: 'https://data.gov.sg/datasets/d_4a086da0a5553be1d89383cd90d07ecd/view',
  lastUpdatedAt,
  fetchedAt,
}
const closuresSource: DatasetSource = {
  datasetId: 'stub_closures',
  url: 'https://data.gov.sg/datasets/d_bda4baa634dd1cc7a6c7cad5f19e2d68/view',
  lastUpdatedAt,
  fetchedAt,
}

// The stub returns the same shapes the endpoint returns, so the provider can swap them.
export const stubCentreData: CentreDataModule = {
  async fetchDiscoveryData(): Promise<DiscoveryData> {
    return {
      centres,
      closuresByCentreId: new Map(closures),
      centresSource,
      closuresSource,
    }
  },

  async lookupCentre(centreId: string): Promise<CentreRecord | null> {
    return centres.find((centre) => centre.id === centreId) ?? null
  },
}
