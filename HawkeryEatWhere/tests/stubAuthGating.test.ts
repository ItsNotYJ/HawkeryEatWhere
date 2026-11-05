import { expect, test } from 'vitest'
import fc from 'fast-check'
import { createStubOperations, type UserRecord } from '../src/contract/stubs/stubs'

// Property 7: Auth gating of operations
// Validates: Requirements R8 AC8

const uid = 'u1'

function seededStore(): Map<string, UserRecord> {
  const store = new Map<string, UserRecord>()
  store.set(uid, {
    walletGeneralCents: 100000,
    walletSupermarketCents: 100000,
    pointsBalance: 100000,
    transactions: [],
    receipts: [],
    vouchers: [],
    progress: [],
  })
  return store
}

// Each operation invoked with a well-formed input. The payloads are deliberately
// valid and funded so the ONLY thing that can reject them is the auth gate: if gating
// were absent these would commit a change against the seeded record.
type Invoke = (ops: ReturnType<typeof createStubOperations>) => Promise<{ ok: boolean; error?: { kind: string } }>

const operations: ReadonlyArray<readonly [string, Invoke]> = [
  [
    'commitSimulatedPurchase',
    (ops) =>
      ops.commitSimulatedPurchase({
        requestId: 'req',
        payload: { merchantId: 'm1', amountCents: 100, allocation: { generalCents: 100, supermarketCents: 0, voucherCents: 0, otherCents: 0, cashCents: 0 } },
      }),
  ],
  ['awardPoints', (ops) => ops.awardPoints({ requestId: 'req', payload: { points: 10, reason: 't' } })],
  ['deductPoints', (ops) => ops.deductPoints({ requestId: 'req', payload: { points: 10, reason: 't' } })],
  ['redeemReward', (ops) => ops.redeemReward({ requestId: 'req', payload: { rewardId: 'rw1', costPoints: 10 } })],
  [
    'advanceChallengeTrailProgress',
    (ops) => ops.advanceChallengeTrailProgress({
      requestId: 'req',
      payload: { event: { kind: 'trail_start', trailId: 'trail-classics' } },
    }),
  ],
]

// No authenticated caller takes two forms: auth itself is null, or auth exists but
// currentUser is null. Both must gate every operation identically.
const noAuthArb = fc.constantFrom<{ currentUser: { uid: string } | null } | null>(null, { currentUser: null })

test('every operation with no authenticated caller returns unauthenticated and changes no record', async () => {
  await fc.assert(
    fc.asyncProperty(fc.constantFrom(...operations), noAuthArb, async ([, invoke], auth) => {
      const store = seededStore()
      const pre = structuredClone(store.get(uid))
      const ops = createStubOperations({ auth, store })

      const r = await invoke(ops)

      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.error!.kind).toBe('unauthenticated')
      // No record changed: the seeded record is untouched.
      expect(store.get(uid)).toEqual(pre)
    }),
    { numRuns: 200 },
  )
})
