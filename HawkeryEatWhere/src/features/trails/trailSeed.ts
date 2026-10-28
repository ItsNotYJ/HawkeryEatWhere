// Static Hawker Trail seed. Trail definitions are configuration, not per-user records.
//
// Centre and merchant identifiers and coordinates were checked against NEA and GoWhere on 28 October 2026.
// The seed is small and lives in code. Upgrade path, move it to a config collection once an admin
// editor is needed.
import { TRAIL_LOCATIONS, type TrailLocation } from './trailLocations'
import { trailTotalPoints } from './trailRewards'
import { haversineMeters } from './withinRadius'

export type RewardSpec =
  | { kind: 'points', points: number }
  | { kind: 'badge', badgeId: string }

export const TRAIL_REGIONS = ['North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-West', 'South-East'] as const
export type TrailRegion = (typeof TRAIL_REGIONS)[number]
export type TrailDifficulty = 'Easy' | 'Moderate' | 'Hard'
export type TrailArtwork = 'market' | 'food' | 'campus'

export type TrailStop = {
  stopId: string,
  centreId: string,
  location: TrailLocation,
  checkInRadiusMeters: number,
  // Present only when the stop also accepts a simulated purchase at its centre.
  // ponytail: merchantCentreId is the centre label used by the simulated merchant seed, which has
  // no stable Centre ids yet. Upgrade path, match on centreId once merchants carry Centre ids.
  qualifyingPurchase?: { description: string, merchantCentreId: string },
}

export type Trail = {
  id: string,
  name: string,
  objective: string,
  theme: string,
  area: TrailRegion,
  distanceBand: string,
  distanceMeters: number,
  difficulty: TrailDifficulty,
  validityStartMs: number,
  validityEndMs: number,
  stops: TrailStop[],
  reward: RewardSpec,
  artwork: TrailArtwork,
  demo?: boolean,
}

type Definition = Omit<Trail, 'stops' | 'distanceBand' | 'distanceMeters' | 'reward' | 'validityStartMs' | 'validityEndMs'> & {
  stopIds: string[], validityStart: string, validityEnd: string, badgeId?: string,
}

const DEFINITIONS: Definition[] = [
  {
    id: 'trail-classics',
    name: 'Tanjong Pagar classics',
    objective: 'Discover Amoy Street, Maxwell and Tanjong Pagar Plaza in one downtown food walk.',
    theme: 'Classic dishes',
    area: 'South',
    difficulty: 'Easy',
    validityStart: '2026-10-01',
    validityEnd: '2026-12-31',
    stopIds: [
      'nea_119461',
      'nea_119469',
      'nea_119389'
    ],
    artwork: 'food'
  },
  {
    id: 'trail-heritage-walk',
    name: 'East side heritage walk',
    objective: 'Connect Old Airport Road hawker favourites with the seaside food culture of East Coast Lagoon.',
    theme: 'Heritage',
    area: 'East',
    difficulty: 'Moderate',
    validityStart: '2026-10-01',
    validityEnd: '2027-01-15',
    stopIds: [
      'nea_119372',
      'nea_119471'
    ],
    artwork: 'market',
    badgeId: 'badge-heritage-walker'
  },
  {
    id: 'trail-summer-sampler',
    name: 'Summer sampler',
    objective: 'An archived summer stop at Chomp Chomp Food Centre.',
    theme: 'Seasonal',
    area: 'North-East',
    difficulty: 'Easy',
    validityStart: '2026-06-01',
    validityEnd: '2026-09-30',
    stopIds: [
      'nea_119489'
    ],
    artwork: 'food'
  },
  {
    id: 'trail-chong-pang-breakfast',
    name: 'Chong Pang breakfast',
    objective: 'Visit the Sembawang Road nasi lemak merchant listed in GoWhere.',
    theme: 'Breakfast',
    area: 'North',
    difficulty: 'Easy',
    validityStart: '2026-10-01',
    validityEnd: '2026-11-15',
    stopIds: [
      'gw_m_merchant_628b379f-0e80-4294-90fa-c56abb1c3ace'
    ],
    artwork: 'food'
  },
  {
    id: 'trail-northern-heartlands',
    name: 'Northern heartland hop',
    objective: 'Explore five food centres from Marsiling to Yishun, with public transport between neighbourhoods.',
    theme: 'Heartland favourites',
    area: 'North',
    difficulty: 'Hard',
    validityStart: '2026-10-01',
    validityEnd: '2027-02-28',
    stopIds: [
      'nea_119367',
      'nea_119368',
      'nea_119365',
      'nea_119454',
      'nea_119448'
    ],
    artwork: 'market'
  },
  {
    id: 'trail-chinatown-kitchens',
    name: 'Chinatown kitchens',
    objective: 'Connect Chinatown Complex, Hong Lim and Maxwell for a taste of downtown hawker culture.',
    theme: 'Heritage',
    area: 'South',
    difficulty: 'Moderate',
    validityStart: '2026-10-01',
    validityEnd: '2026-11-30',
    stopIds: [
      'nea_119379',
      'nea_119445',
      'nea_119469'
    ],
    artwork: 'market'
  },
  {
    id: 'trail-southern-market-marathon',
    name: 'Southern market marathon',
    objective: 'Make five market stops from Tanjong Pagar to Alexandra, with breaks and transport as needed.',
    theme: 'Market discovery',
    area: 'South',
    difficulty: 'Hard',
    validityStart: '2026-10-01',
    validityEnd: '2027-01-31',
    stopIds: [
      'nea_119389',
      'nea_119469',
      'nea_119478',
      'nea_119437',
      'nea_119413'
    ],
    artwork: 'market'
  },
  {
    id: 'trail-tampines-round-market',
    name: 'Tampines market morning',
    objective: 'Discover the round market highlighted in the Tampines Heritage Trail.',
    theme: 'Breakfast',
    area: 'East',
    difficulty: 'Easy',
    validityStart: '2026-10-01',
    validityEnd: '2026-12-15',
    stopIds: [
      'nea_119381'
    ],
    artwork: 'food'
  },
  {
    id: 'trail-eastern-township-hop',
    name: 'Eastern township hop',
    objective: 'Explore Bedok and Tampines neighbourhood food centres on a longer outing.',
    theme: 'Heartland favourites',
    area: 'East',
    difficulty: 'Hard',
    validityStart: '2026-10-01',
    validityEnd: '2027-03-31',
    stopIds: [
      'nea_119406',
      'nea_119401',
      'nea_119404',
      'nea_119381',
      'nea_119432'
    ],
    artwork: 'market'
  },
  {
    id: 'trail-taman-jurong-taster',
    name: 'Taman Jurong taster',
    objective: 'Discover the market linked to the former Yung Sheng food centre, remembered as 60 stalls.',
    theme: 'Heritage',
    area: 'West',
    difficulty: 'Easy',
    validityStart: '2026-10-01',
    validityEnd: '2026-11-22',
    stopIds: [
      'nea_119380'
    ],
    artwork: 'market'
  },
  {
    id: 'trail-jurong-market-link',
    name: 'Jurong market link',
    objective: 'Connect Jurong West, Boon Lay, Taman Jurong and Yuhua through neighbourhood food culture.',
    theme: 'Market discovery',
    area: 'West',
    difficulty: 'Hard',
    validityStart: '2026-10-01',
    validityEnd: '2027-02-15',
    stopIds: [
      'nea_119439',
      'nea_119409',
      'nea_119380',
      'nea_119440',
      'nea_119361'
    ],
    artwork: 'market'
  },
  {
    id: 'trail-hougang-community-table',
    name: 'Hougang community table',
    objective: 'Explore Hainanese Village and Kovan in the wider Hougang heritage neighbourhood.',
    theme: 'Heritage',
    area: 'North-East',
    difficulty: 'Moderate',
    validityStart: '2026-10-01',
    validityEnd: '2026-12-20',
    stopIds: [
      'nea_119435',
      'nea_119433'
    ],
    artwork: 'market'
  },
  {
    id: 'trail-north-east-food-link',
    name: 'North east food link',
    objective: 'Travel from Serangoon Gardens through Hougang and Fernvale to One Punggol.',
    theme: 'Heartland favourites',
    area: 'North-East',
    difficulty: 'Hard',
    validityStart: '2026-10-01',
    validityEnd: '2027-01-24',
    stopIds: [
      'nea_119472',
      'nea_119433',
      'nea_119419',
      'nea_119452',
      'nea_119453'
    ],
    artwork: 'food'
  },
  {
    id: 'trail-senja-first-bite',
    name: 'Senja first bite',
    objective: 'Start with one neighbourhood food stop at Senja Hawker Centre.',
    theme: 'Breakfast',
    area: 'North-West',
    difficulty: 'Easy',
    validityStart: '2026-10-01',
    validityEnd: '2026-11-29',
    stopIds: [
      'nea_119456'
    ],
    artwork: 'food'
  },
  {
    id: 'trail-north-west-market-link',
    name: 'North west market link',
    objective: 'Connect Bukit Panjang, Senja, Bukit Batok West and the Bukit Timah interim centre.',
    theme: 'Market discovery',
    area: 'North-West',
    difficulty: 'Hard',
    validityStart: '2026-10-01',
    validityEnd: '2027-02-07',
    stopIds: [
      'nea_119415',
      'nea_119456',
      'nea_119458',
      'nea_119460'
    ],
    artwork: 'market'
  },
  {
    id: 'trail-ayer-rajah-table',
    name: 'Ayer Rajah table',
    objective: 'Try a compact West Coast food stop at Ayer Rajah Food Centre.',
    theme: 'Classic favourites',
    area: 'South-West',
    difficulty: 'Easy',
    validityStart: '2026-10-01',
    validityEnd: '2026-12-06',
    stopIds: [
      'nea_119444'
    ],
    artwork: 'food'
  },
  {
    id: 'trail-clementi-west-coast',
    name: 'Clementi to West Coast',
    objective: 'Connect Clementi Avenue 3, Clementi West and Ayer Rajah on a neighbourhood food outing.',
    theme: 'Heartland favourites',
    area: 'South-West',
    difficulty: 'Moderate',
    validityStart: '2026-10-01',
    validityEnd: '2027-01-10',
    stopIds: [
      'nea_119422',
      'nea_119423',
      'nea_119444'
    ],
    artwork: 'market'
  },
  {
    id: 'trail-geylang-serai-sweets',
    name: 'Geylang Serai sweets',
    objective: 'Visit Geylang Serai Market and the Haig Road putu piring merchant listed in GoWhere.',
    theme: 'Sweet treats',
    area: 'South-East',
    difficulty: 'Easy',
    validityStart: '2026-10-01',
    validityEnd: '2026-11-08',
    stopIds: [
      'nea_119427',
      'gw_m_merchant_c5cc611f-a90d-46eb-8856-5294ac536f82'
    ],
    artwork: 'food'
  },
  {
    id: 'trail-south-east-coast-table',
    name: 'South east coast table',
    objective: 'Explore Geylang Serai, Haig Road, Dunman, Marine Parade and East Coast Lagoon.',
    theme: 'Coastal favourites',
    area: 'South-East',
    difficulty: 'Hard',
    validityStart: '2026-10-01',
    validityEnd: '2026-10-15',
    stopIds: [
      'nea_119427',
      'nea_119429',
      'nea_119481',
      'nea_119364',
      'nea_119471'
    ],
    artwork: 'market'
  },
  {
    id: 'trail-katong-coast-link',
    name: 'Katong to the coast',
    objective: 'Connect Dunman Food Centre, Marine Parade and East Coast Lagoon for a coastal neighbourhood outing.',
    theme: 'Coastal favourites',
    area: 'South-East',
    difficulty: 'Moderate',
    validityStart: '2026-10-01',
    validityEnd: '2027-03-14',
    stopIds: ['nea_119481', 'nea_119364', 'nea_119471'],
    artwork: 'food',
  },
  {
    id: 'trail-ntu-ccds-demo',
    name: 'NTU CCDS lab demo',
    objective: 'A mock presentation trail at NTU Block N4, the CCDS teaching lab block. No merchant purchase is required.',
    theme: 'Campus demo',
    area: 'West',
    difficulty: 'Easy',
    validityStart: '2026-10-01',
    validityEnd: '2027-06-30',
    stopIds: [
      'demo_ntu_ccds_n4'
    ],
    artwork: 'campus',
    demo: true
  }
]

export const TRAILS: Trail[] = DEFINITIONS.map(definition => {
  const stops: TrailStop[] = definition.stopIds.map((centreId, index) => ({
    stopId: `stop-${index + 1}`,
    centreId,
    location: TRAIL_LOCATIONS[centreId],
    checkInRadiusMeters: definition.demo ? 200 : 500,
    ...(definition.id === 'trail-classics' && index === 1 && {
      qualifyingPurchase: {
        description: 'A simulated purchase at Pandan Kopi in this centre also completes this stop',
        merchantCentreId: 'Maxwell Food Centre',
      },
    }),
  }))
  // Straight line legs provide a consistent estimate, not a claim about a walkable route.
  const distanceMeters = stops.reduce((total, stop, index) => total + (index === 0 ? 0 : haversineMeters(stops[index - 1].location, stop.location)), 0)
  return {
    id: definition.id, name: definition.name, objective: definition.objective,
    theme: definition.theme, area: definition.area, difficulty: definition.difficulty,
    artwork: definition.artwork, demo: definition.demo,
    validityStartMs: Date.parse(`${definition.validityStart}T00:00:00+08:00`),
    validityEndMs: Date.parse(`${definition.validityEnd}T23:59:59.999+08:00`),
    distanceBand: distanceMeters < 1000 ? 'Under 1 km' : distanceMeters < 3000 ? '1 to 3 km' : distanceMeters < 5000 ? '3 to 5 km' : 'Over 5 km',
    distanceMeters, stops,
    reward: definition.badgeId ? { kind: 'badge', badgeId: definition.badgeId } : { kind: 'points', points: trailTotalPoints({ stops, difficulty: definition.difficulty }) },
  }
})
