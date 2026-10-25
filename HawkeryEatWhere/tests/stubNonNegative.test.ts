import { expect, test } from 'vitest'
import fc from 'fast-check'
import { createStubOperations, type UserRecord } from '../src/contract/stubs/stubs'

// Property 8: Non-negative balances and points
// Validates: Requirements R8 AC3, R7 AC2

const uid = 'u1'
const auth = { currentUser: { uid } }

function seededStore(generalCents: number, supermarketCents: number, pointsBalance: number): Map<string, UserRecord> {
  const store = new Map<string, UserRecord>()
  store.set(uid, {
    walletGeneralCents: generalCents,
    walletSupermarketCents: supermarketCents,
    pointsBalance,
    transactions: [],
    receipts: [],
    vouchers: [],
    progress: [],
  })
  return store
}

// A wallet balance paired with a purchase whose allocation overdraws at least one
// bucket: general or supermarket draws more than its seeded funds. Validation would
// otherwise pass (integer, non-negative, split sums to the total), so the ONLY reason
// to reject is the non-negative balance guard.
const overdrawPurchaseArb = fc
  .record({
    general: fc.integer({ min: 0, max: 100000 }),
    supermarket: fc.integer({ min: 0, max: 100000 }),
    overGeneral: fc.integer({ min: 0, max: 100000 }),
    overSupermarket: fc.integer({ min: 0, max: 100000 }),
  })
  .filter(({ general, supermarket, overGeneral, overSupermarket }) => general + supermarket + overGeneral + overSupermarket <= 100000)
  // Force at least one bucket to overdraw: add a positive excess to one side.
  .filter(({ overGeneral, overSupermarket }) => overGeneral + overSupermarket > 0)
  .map(({ general, supermarket, overGeneral, overSupermarket }) => {
    const generalCents = general + overGeneral
    const supermarketCents = supermarket + overSupermarket
    return {
      seed: { generalCents: general, supermarketCents: supermarket },
      payload: {
        merchantId: 'm1',
    transactionLimitCents: 9_999_999,
        amountCents: generalCents + supermarketCents,
        allocation: { generalCents, supermarketCents, voucherCents: 0, otherCents: 0, cashCents: 0 },
      },
    }
  })

test('a purchase that would overdraw a wallet bucket returns conflict and leaves the record unchanged', async () => {
  await fc.assert(
    fc.asyncProperty(overdrawPurchaseArb, async ({ seed, payload }) => {
      const store = seededStore(seed.generalCents, seed.supermarketCents, 0)
      const pre = structuredClone(store.get(uid))
      const ops = createStubOperations({ auth, store })

      const r = await ops.commitSimulatedPurchase({ requestId: 'req', payload })

      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.error.kind).toBe('conflict')
      // Non-negative guard held: no bucket went below zero because nothing committed.
      expect(store.get(uid)).toEqual(pre)
    }),
    { numRuns: 200 },
  )
})

// A points balance paired with a deduction larger than it: deducting would push the
// balance below zero. Validation passes (integer, non-negative points), so only the
// non-negative guard can reject.
const pointsUnderflowArb = fc
  .record({ balance: fc.integer({ min: 0, max: 100000 }), excess: fc.integer({ min: 1, max: 100000 }) })
  .map(({ balance, excess }) => ({ balance, points: balance + excess }))

test('a deduction that would push points below zero returns conflict and leaves points unchanged', async () => {
  await fc.assert(
    fc.asyncProperty(pointsUnderflowArb, async ({ balance, points }) => {
      const store = seededStore(0, 0, balance)
      const pre = structuredClone(store.get(uid))
      const ops = createStubOperations({ auth, store })

      const r = await ops.deductPoints({ requestId: 'req', payload: { points, reason: 't' } })

      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.error.kind).toBe('conflict')
      expect(store.get(uid)).toEqual(pre)
    }),
    { numRuns: 200 },
  )
})

test('a redemption that would push points below zero returns conflict and leaves points unchanged', async () => {
  await fc.assert(
    fc.asyncProperty(pointsUnderflowArb, async ({ balance, points }) => {
      const store = seededStore(0, 0, balance)
      const pre = structuredClone(store.get(uid))
      const ops = createStubOperations({ auth, store })

      const r = await ops.redeemReward({ requestId: 'req', payload: { rewardId: 'rw1', costPoints: points } })

      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.error.kind).toBe('conflict')
      expect(store.get(uid)).toEqual(pre)
    }),
    { numRuns: 200 },
  )
})
