import { expect, test } from 'vitest'
import fc from 'fast-check'
import { createStubOperations, type UserRecord } from '../src/contract/stubs/stubs'

// Property 6: Request-ID idempotency
// Validates: Requirements R8 AC6, R8 AC7, R9 AC4

const uid = 'u1'
const auth = { currentUser: { uid } }

function seededStore(pointsBalance: number): Map<string, UserRecord> {
  const store = new Map<string, UserRecord>()
  store.set(uid, {
    walletGeneralCents: 0,
    walletSupermarketCents: 0,
    pointsBalance,
    transactions: [],
    receipts: [],
    vouchers: [],
    progress: [],
  })
  return store
}

// A sequence of distinct point awards. The first entry is the one replayed under a
// shared requestId; the rest carry different payloads to prove the replay ignores them.
const sequenceArb = fc.array(fc.integer({ min: 0, max: 10000 }), { minLength: 2, maxLength: 10 })

test('a repeated requestId applies only once; later calls return the first result with no further effect', async () => {
  await fc.assert(
    fc.asyncProperty(sequenceArb, async (points) => {
      const store = seededStore(0)
      const ops = createStubOperations({ auth, store })

      // First call under the shared requestId commits points[0].
      const first = await ops.awardPoints({ requestId: 'dup', payload: { points: points[0], reason: 't' } })
      expect(first.ok).toBe(true)
      const afterFirst = store.get(uid)!.pointsBalance

      // Every later call reuses the same requestId with a different payload.
      for (let i = 1; i < points.length; i++) {
        const replay = await ops.awardPoints({ requestId: 'dup', payload: { points: points[i], reason: 't' } })
        // Returns the exact first committed result, not a recomputation of the new payload.
        expect(replay).toEqual(first)
        // No further effect: balance stays at the first commit.
        expect(store.get(uid)!.pointsBalance).toBe(afterFirst)
      }

      // The committed balance reflects points[0] alone, none of the replayed payloads.
      expect(afterFirst).toBe(points[0])
    }),
    { numRuns: 200 },
  )
})

test('a missing or empty requestId is rejected with no state change', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 0, max: 10000 }),
      // An empty string, or an input object with no requestId field at all.
      fc.constantFrom<CommitInputLike>({ requestId: '' }, {}),
      async (points, badInput) => {
        const store = seededStore(500)
        const pre = structuredClone(store.get(uid))
        const ops = createStubOperations({ auth, store })

        // Cast through unknown: the test deliberately feeds a malformed CommitInput to
        // exercise the mandatory-requestId guard that the type system would otherwise block.
        const r = await ops.awardPoints({ ...badInput, payload: { points, reason: 't' } } as never)

        expect(r.ok).toBe(false)
        if (!r.ok) expect(r.error.kind).toBe('missing_request_id')
        // No record changed.
        expect(store.get(uid)).toEqual(pre)
      },
    ),
    { numRuns: 200 },
  )
})

type CommitInputLike = { requestId?: string }
