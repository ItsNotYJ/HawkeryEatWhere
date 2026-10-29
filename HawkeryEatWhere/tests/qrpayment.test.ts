import { expect, test } from 'vitest'
import fc from 'fast-check'
import { parseSgdToCents, formatCentsToSgd, validateAllocation, eligibleCdcCents } from '../src/features/qrpayment/money'
import { decodeMerchantPayload, resolveMerchant } from '../src/features/qrpayment/merchant'
import { merchantSeed } from '../src/features/qrpayment/merchantSeed'
import { cdcDisplayPayload } from '../src/features/qrpayment/cdcDisplay'
import { expiringSoon } from '../src/features/qrpayment/cdcWalletService'
import { createStubOperations, type UserRecord } from '../src/contract/stubs/stubs'

const allocation = (generalCents = 0) => ({ generalCents, supermarketCents: 0, voucherCents: 0, otherCents: 0, cashCents: 0 })
const seed = (): UserRecord => ({ walletGeneralCents: 10000, walletSupermarketCents: 10000, pointsBalance: 0, transactions: [], receipts: [], progress: [], vouchers: [{ voucherId: 'v1', rewardId: 'r1', costPoints: 10, valueCents: 100 }] })

test('local receipts preserve points before and after a purchase across retries and later awards', async () => {
  const store = new Map([['u1', { ...seed(), pointsBalance: 100 }]])
  const ops = createStubOperations({ auth: { currentUser: { uid: 'u1' } }, store })
  const input = { requestId: 'receipt-points', payload: { merchantId: 'm2', amountCents: 500, allocation: allocation(500) } }
  const first = await ops.commitSimulatedPurchase(input)
  expect(first.ok).toBe(true)
  await ops.awardPoints({ requestId: 'later-award', payload: { points: 20, reason: 'Later award' } })
  expect(await ops.commitSimulatedPurchase(input)).toEqual(first)
  expect(store.get('u1')!.receipts).toHaveLength(1)
  expect(store.get('u1')!.receipts[0]).toMatchObject({ pointsEarned: 7, pointsBalanceBefore: 100, pointsBalanceAfter: 107 })
  expect(store.get('u1')!.pointsBalance).toBe(127)
})

test('Feature: scan-qr-payment, Property 1: Merchant resolution matches the seed', () => {
  fc.assert(fc.property(fc.string(), raw => {
    expect(resolveMerchant(decodeMerchantPayload(raw))?.qrPayload ?? null).toBe(merchantSeed.some(m => m.qrPayload === raw) ? raw : null)
  }), { numRuns: 100 })
  for (const merchant of merchantSeed) expect(resolveMerchant(decodeMerchantPayload(merchant.qrPayload))).toEqual(merchant)
})
test('Feature: scan-qr-payment, Property 2: SGD and cents round-trip and validation', () => {
  fc.assert(fc.property(fc.integer({ min: 1, max: 100000 }), cents => {
    expect(parseSgdToCents(formatCentsToSgd(cents))).toEqual({ ok: true, cents })
    expect(parseSgdToCents(`${formatCentsToSgd(cents)}0`)).toEqual({ ok: false, reason: 'too_many_dp' })
  }), { numRuns: 100 })
  for (const [input, reason] of [['', 'empty'], ['0', 'nonpositive'], ['-1', 'nonpositive'], ['abc', 'nonpositive'], ['1.001', 'too_many_dp'], ['1000.01', 'over_limit']]) expect(parseSgdToCents(input)).toEqual({ ok: false, reason })
  expect(parseSgdToCents('0.01')).toEqual({ ok: true, cents: 1 })
  expect(parseSgdToCents('1200', 120000)).toEqual({ ok: true, cents: 120000 })
})
test('Feature: scan-qr-payment, Property 4: Allocation parts are whole cents and sum to the total', () => {
  fc.assert(fc.property(fc.array(fc.integer({ min: 0, max: 10000 }), { minLength: 5, maxLength: 5 }), parts => {
    const total = parts.reduce((a, b) => a + b, 0)
    const split = { generalCents: parts[0], supermarketCents: parts[1], voucherCents: parts[2], otherCents: parts[3], cashCents: parts[4] }
    expect(validateAllocation(total, split)).toBe(total > 0)
    expect(validateAllocation(total + 1, split)).toBe(false)
    expect(validateAllocation(total, { ...split, cashCents: -1 })).toBe(false)
    expect(validateAllocation(total, { ...split, cashCents: 0.5 })).toBe(false)
  }), { numRuns: 100 })
})
test('Feature: scan-qr-payment, Properties 3, 6, 7: exact bounded category deduction and points once', async () => {
  await fc.assert(fc.asyncProperty(fc.integer({ min: 1, max: 10000 }), async cents => {
    const store = new Map([['u1', seed()]])
    const ops = createStubOperations({ auth: { currentUser: { uid: 'u1' } }, store })
    const input = { requestId: 'purchase', payload: { merchantId: 'm2', amountCents: cents, allocation: allocation(cents) } }
    const result = await ops.commitSimulatedPurchase(input)
    expect(result.ok).toBe(true)
    const after = structuredClone(store.get('u1'))
    expect(after?.walletGeneralCents).toBe(10000 - cents)
    expect(after?.pointsBalance).toBe(Math.floor(cents * 1.5 / 100))
    expect(await ops.commitSimulatedPurchase(input)).toEqual(result)
    expect(store.get('u1')).toEqual(after)
    expect((await ops.commitSimulatedPurchase({ ...input, requestId: '' })).ok).toBe(false)
    expect((await ops.commitSimulatedPurchase({ requestId: 'wrong-category', payload: { ...input.payload, allocation: { ...allocation(), supermarketCents: cents } } })).ok).toBe(false)
    expect(store.get('u1')).toEqual(after)
    expect(eligibleCdcCents({ generalCents: cents, supermarketCents: 2 }, false)).toBe(cents)
    expect(eligibleCdcCents({ generalCents: cents, supermarketCents: 2 }, true)).toBe(cents + 2)
  }), { numRuns: 100 })
})
test('Feature: scan-qr-payment, Property 8: A Reward Voucher is used at most once', async () => {
  const store = new Map([['u1', seed()]])
  const ops = createStubOperations({ auth: { currentUser: { uid: 'u1' } }, store })
  const payload = { merchantId: 'm2', amountCents: 100, allocation: { ...allocation(), voucherCents: 100 }, voucherId: 'v1' }
  expect((await ops.commitSimulatedPurchase({ requestId: 'first', payload })).ok).toBe(true)
  const after = structuredClone(store.get('u1'))
  expect(store.get('u1')?.vouchers[0].used).toBe(true)
  expect((await ops.commitSimulatedPurchase({ requestId: 'second', payload })).ok).toBe(false)
  expect(store.get('u1')).toEqual(after)
})
test('Feature: scan-qr-payment, Property 5: Voucher failure leaves the entire record unchanged', async () => {
  const store = new Map([['u1', seed()]])
  const before = structuredClone(store.get('u1'))
  const ops = createStubOperations({ auth: { currentUser: { uid: 'u1' } }, store, failInjector: key => key === 'voucher' })
  expect((await ops.commitSimulatedPurchase({ requestId: 'first', payload: { merchantId: 'm2', amountCents: 100, allocation: { ...allocation(), voucherCents: 100 }, voucherId: 'v1' } })).ok).toBe(false)
  expect(store.get('u1')).toEqual(before)
})
test('Feature: scan-qr-payment, Property 9: Generate CDC QR performs no state mutation', () => {
  fc.assert(fc.property(fc.string(), fc.integer({ min: 0, max: 100000 }), fc.constantFrom('general' as const, 'supermarket' as const), (input, balance, category) => {
    const before = seed()
    const snapshot = structuredClone(before)
    const result = cdcDisplayPayload(input, balance, category)
    if ('payload' in result) expect(result.cents > 0 && result.cents <= balance).toBe(true)
    expect(before).toEqual(snapshot)
  }), { numRuns: 100 })
  expect(cdcDisplayPayload('1', 100, 'general')).toEqual({ cents: 100, payload: 'HEW-CDC-DISPLAY:general:100' })
  expect(cdcDisplayPayload('1', 100, 'supermarket')).toEqual({ cents: 100, payload: 'HEW-CDC-DISPLAY:supermarket:100' })
  expect(decodeMerchantPayload('HEW-CDC-DISPLAY:general:100')).toBeNull()
  expect(decodeMerchantPayload('HEW-CDC-DISPLAY:supermarket:100')).toBeNull()
  expect(cdcDisplayPayload('1.01', 100, 'supermarket')).toHaveProperty('error')
})
test('expiry warning includes the thirty day boundary and excludes expired balances', () => {
  const wallet = { generalCents: 1, supermarketCents: 1, generalExpiry: 30 * 86400000, supermarketExpiry: -1, householdId: 'demo', simulated: true as const }
  expect(expiringSoon(wallet, 0)).toEqual({ general: true, supermarket: false })
  expect(expiringSoon({ ...wallet, generalExpiry: wallet.generalExpiry + 1 }, 0).general).toBe(false)
})

test.each([[100, 1], [200, 3], [850, 12], [1000, 15]])('purchase of %i cents earns %i whole points at 1.5 per dollar', async (amountCents, expected) => {
  const store = new Map([['u1', seed()]])
  const ops = createStubOperations({ auth: { currentUser: { uid: 'u1' } }, store })
  const result = await ops.commitSimulatedPurchase({ requestId: 'rate', payload: { merchantId: 'm2', amountCents, allocation: allocation(amountCents) } })
  expect(result).toMatchObject({ ok: true, result: { pointsEarned: expected } })
  expect(store.get('u1')?.pointsBalance).toBe(expected)
})

test('caller cannot raise the internal purchase limit', async () => {
  const store = new Map([['u1', seed()]])
  const before = structuredClone(store.get('u1'))
  const ops = createStubOperations({ auth: { currentUser: { uid: 'u1' } }, store })
  const amountCents = 100001
  const result = await ops.commitSimulatedPurchase({ requestId: 'raised-limit', payload: { merchantId: 'm2', amountCents, transactionLimitCents: 9999999, allocation: { ...allocation(), otherCents: amountCents } } })
  expect(result).toEqual({ ok: false, error: { kind: 'validation' } })
  expect(store.get('u1')).toEqual(before)
})


test.each([Infinity, NaN, '100000', 0, -1])('invalid caller limit %s remains rejected', async limit => {
  const store = new Map([['u1', seed()]])
  const ops = createStubOperations({ auth: { currentUser: { uid: 'u1' } }, store })
  const result = await ops.commitSimulatedPurchase({ requestId: 'invalid-limit', payload: { merchantId: 'm2', amountCents: 100, transactionLimitCents: limit as number, allocation: allocation(100) } })
  expect(result).toEqual({ ok: false, error: { kind: 'validation' } })
})
