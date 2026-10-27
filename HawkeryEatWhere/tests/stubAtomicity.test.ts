import { expect, test } from 'vitest'
import fc from 'fast-check'
import { createStubOperations, type UserRecord } from '../src/contract/stubs/stubs'

// Property 5: Commit atomicity (all-or-nothing)
// Validates: Requirements R8 AC3, R8 AC4, R9 AC2

const uid = 'u1'
const auth = { currentUser: { uid } }

// The purchase operation touches these affected record keys in one atomic commit.
const AFFECTED = ['wallet', 'transaction', 'receipt', 'points', 'progress'] as const

function seededStore(generalCents: number, supermarketCents: number): Map<string, UserRecord> {
  const store = new Map<string, UserRecord>()
  store.set(uid, {
    walletGeneralCents: generalCents,
    walletSupermarketCents: supermarketCents,
    pointsBalance: 0,
    transactions: [],
    receipts: [],
    vouchers: [],
    progress: [],
  })
  return store
}

// A purchase whose allocation is funded by the seeded wallet, so a clean commit succeeds.
const validPurchaseArb = fc
  .record({ generalCents: fc.integer({ min: 1, max: 100000 }), supermarketCents: fc.integer({ min: 0, max: 100000 }) })
  .filter(({ generalCents, supermarketCents }) => generalCents + supermarketCents <= 100000)
  .map(({ generalCents, supermarketCents }) => ({
    merchantId: 'm1',
    transactionLimitCents: 9_999_999,
    amountCents: generalCents + supermarketCents,
    allocation: { generalCents, supermarketCents, voucherCents: 0, otherCents: 0, cashCents: 0 },
  }))

test('forcing one affected update to fail leaves post-state equal to pre-state', async () => {
  await fc.assert(
    fc.asyncProperty(validPurchaseArb, fc.constantFrom(...AFFECTED), async (payload, failKey) => {
      // Note: the store map holds UserRecord references the stub replaces wholesale on commit,
      // so snapshot the record value, not the map, to compare pre vs post.
      const store = seededStore(payload.allocation.generalCents, payload.allocation.supermarketCents)
      const pre = structuredClone(store.get(uid))
      const ops = createStubOperations({ auth, store, failInjector: (k) => k === failKey })

      const r = await ops.commitSimulatedPurchase({ requestId: 'req1', payload })

      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.error.kind).toBe('internal')
      // Every affected record is untouched: the whole record equals its pre-state.
      expect(store.get(uid)).toEqual(pre)
    }),
    { numRuns: 200 },
  )
})

test('a fully valid commit reflects the change in every affected record', async () => {
  await fc.assert(
    fc.asyncProperty(validPurchaseArb, async (payload) => {
      const store = seededStore(payload.allocation.generalCents, payload.allocation.supermarketCents)
      const ops = createStubOperations({ auth, store })

      const r = await ops.commitSimulatedPurchase({ requestId: 'req1', payload })

      expect(r.ok).toBe(true)
      const after = store.get(uid)!
      // wallet affected: both buckets drawn down to exactly zero (fully funded by seed).
      expect(after.walletGeneralCents).toBe(0)
      expect(after.walletSupermarketCents).toBe(0)
      // transaction and receipt affected: one record each, mirroring the purchase.
      expect(after.transactions).toHaveLength(1)
      expect(after.receipts).toHaveLength(1)
      expect(after.transactions[0].amountCents).toBe(payload.amountCents)
      expect(after.receipts[0]).toEqual({ ...after.transactions[0], pointsBalanceBefore: 0, pointsBalanceAfter: Math.floor(payload.amountCents * 1.5 / 100) })
      // points affected: earned points credited and matching the committed result.
      const expectedPoints = Math.floor(payload.amountCents * 1.5 / 100)
      expect(after.pointsBalance).toBe(expectedPoints)
      if (r.ok) expect(r.result.pointsEarned).toBe(expectedPoints)
    }),
    { numRuns: 200 },
  )
})
