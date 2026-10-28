// Static Hawker Trail seed. Trail definitions are configuration, not per-user records.
//
// ponytail: centre ids are live NEA ids (nea_ plus the dataset OBJECTID), checked against
// data.gov.sg on 28 Oct 2026. With VITE_USE_REAL_CENTRE_DATA off, the stub uses other ids, so
// stops show as unavailable. Recheck these ids if the publisher renumbers the dataset.
// The seed is small and lives in code. Upgrade path, move it to a config collection once an admin
// editor is needed.

export type RewardSpec =
  | { kind: 'points', points: number }
  | { kind: 'badge', badgeId: string }

export type TrailStop = {
  stopId: string,
  centreId: string,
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
  area: string,
  distanceBand: string,
  difficulty: string,
  validityStartMs: number,
  validityEndMs: number,
  stops: TrailStop[],
  reward: RewardSpec,
}

export const TRAILS: Trail[] = [
  {
    id: 'trail-classics',
    name: 'Tanjong Pagar classics',
    objective: 'Visit three central hawker centres known for classic local dishes',
    theme: 'Classic dishes',
    area: 'Central',
    distanceBand: '1 to 3 km',
    difficulty: 'Easy',
    validityStartMs: Date.UTC(2026, 9, 1),
    validityEndMs: Date.UTC(2026, 11, 31, 23, 59, 59),
    stops: [
      { stopId: 'stop-1', centreId: 'nea_119461', checkInRadiusMeters: 500 },
      {
        stopId: 'stop-2',
        centreId: 'nea_119469',
        checkInRadiusMeters: 500,
        qualifyingPurchase: {
          description: 'A simulated purchase at Pandan Kopi in this centre also completes this stop',
          merchantCentreId: 'Maxwell Food Centre',
        },
      },
      { stopId: 'stop-3', centreId: 'nea_119408', checkInRadiusMeters: 500 },
    ],
    reward: { kind: 'points', points: 50 },
  },
  {
    id: 'trail-heritage-walk',
    name: 'East side heritage walk',
    objective: 'Check in at two long running eastern food centres',
    theme: 'Heritage',
    area: 'East',
    distanceBand: '3 to 5 km',
    difficulty: 'Moderate',
    validityStartMs: Date.UTC(2026, 9, 1),
    validityEndMs: Date.UTC(2026, 11, 31, 23, 59, 59),
    stops: [
      { stopId: 'stop-1', centreId: 'nea_119372', checkInRadiusMeters: 500 },
      { stopId: 'stop-2', centreId: 'nea_119471', checkInRadiusMeters: 500 },
    ],
    reward: { kind: 'badge', badgeId: 'badge-heritage-walker' },
  },
  {
    // Ended trail, used to show the expired state in history and start rejection.
    id: 'trail-summer-sampler',
    name: 'Summer sampler',
    objective: 'Try one north eastern supper favourite during the summer',
    theme: 'Seasonal',
    area: 'North East',
    distanceBand: 'Under 1 km',
    difficulty: 'Easy',
    validityStartMs: Date.UTC(2026, 5, 1),
    validityEndMs: Date.UTC(2026, 8, 30, 23, 59, 59),
    stops: [{ stopId: 'stop-1', centreId: 'nea_119489', checkInRadiusMeters: 500 }],
    reward: { kind: 'points', points: 20 },
  },
]
