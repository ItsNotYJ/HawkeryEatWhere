import { expect, test } from 'vitest'
import fc from 'fast-check'
import { createStubOperations, SIMULATED_FIELDS, type UserRecord } from '../src/contract/stubs/stubs'

// Property 9: Simulated-only value
// Validates: Requirements R15 AC2

const uid = 'u1'
const auth = { currentUser: { uid } }

// Seed a well-funded record so operations commit rather than conflict, so we observe
// a produced record for every operation.
function seededStore(): Map<string, UserRecord> {
  const store = new Map<string, UserRecord>()
  store.set(uid, {
    walletGeneralCents: 1_000_000,
    walletSupermarketCents: 1_000_000,
    pointsBalance: 1_000_000,
    transactions: [],
    receipts: [],
    vouchers: [],
    progress: [],
  })
  return store
}

const allowed = new Set<string>(SIMULATED_FIELDS as readonly string[])

// Any key outside SIMULATED_FIELDS would be a real-money or external-payment field
// (e.g. a card number, bank balance, payout). Assert none ever appears, and that every
// stored value lives in a simulated cents field or its derived simulated collection.
function assertSimulatedOnly(rec: UserRecord): void {
  for (const key of Object.keys(rec)) {
    expect(allowed.has(key)).toBe(true)
  }
  // The three scalar value fields are the only places a balance lives, all cents, all
  // integers. No alternate real-money representation exists on the record.
  expect(Number.isInteger(rec.walletGeneralCents)).toBe(true)
  expect(Number.isInteger(rec.walletSupermarketCents)).toBe(true)
  expect(Number.isInteger(rec.pointsBalance)).toBe(true)
  // Nested transaction/receipt records only ever carry cents amounts, no currency,
  // card, or external-payment reference field.
  const txnKeys = new Set(['transactionId', 'merchantId', 'amountCents', 'allocation', 'pointsEarned', 'merchantName', 'stallNumber', 'centreId', 'at', 'simulated', 'voucherId', 'pointsBalanceBefore', 'pointsBalanceAfter', 'originalAmountCents', 'cashbackCents', 'cashbackPercent', 'membershipTier'])
  for (const t of [...rec.transactions, ...rec.receipts]) {
    for (const k of Object.keys(t)) expect(txnKeys.has(k)).toBe(true)
    for (const k of Object.keys(t.allocation)) expect(['generalCents', 'supermarketCents', 'voucherCents', 'otherCents', 'cashCents'].includes(k)).toBe(true)
  }
}

// A fully valid, funded purchase: integer amount, split sums to the total, within funds.
const purchaseArb = fc
  .record({ generalCents: fc.integer({ min: 1, max: 1000 }), supermarketCents: fc.integer({ min: 0, max: 1000 }) })
  .map(({ generalCents, supermarketCents }) => ({
    merchantId: 'm1',
    transactionLimitCents: 9_999_999,
    amountCents: generalCents + supermarketCents,
    allocation: { generalCents, supermarketCents, voucherCents: 0, otherCents: 0, cashCents: 0 },
  }))

const pointsArb = fc.integer({ min: 0, max: 1000 })

test('every operation produces a record that keeps value only in simulated cents fields', async () => {
  await fc.assert(
    fc.asyncProperty(
      purchaseArb,
      pointsArb,
      pointsArb,
      pointsArb,
      async (purchase, award, deduct, redeem) => {
        const store = seededStore()
        const ops = createStubOperations({ auth, store })

        const buy = await ops.commitSimulatedPurchase({ requestId: 'r1', payload: purchase })
        expect(buy.ok).toBe(true)
        assertSimulatedOnly(store.get(uid)!)

        await ops.awardPoints({ requestId: 'r2', payload: { points: award, reason: 't' } })
        assertSimulatedOnly(store.get(uid)!)

        await ops.deductPoints({ requestId: 'r3', payload: { points: deduct, reason: 't' } })
        assertSimulatedOnly(store.get(uid)!)

        await ops.redeemReward({ requestId: 'r4', payload: { rewardId: 'rw1', costPoints: redeem } })
        assertSimulatedOnly(store.get(uid)!)

        await ops.advanceChallengeTrailProgress({
          requestId: 'r5',
          payload: { event: { kind: 'trail_start', trailId: 'trail-classics' } },
        })
        assertSimulatedOnly(store.get(uid)!)
      },
    ),
    { numRuns: 200 },
  )
})
