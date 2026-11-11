// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import PaymentReceipt from '../src/features/qrpayment/PaymentReceipt'
import { applyCashback } from '../src/features/qrpayment/money'
import { tierFor } from '../src/features/rewards/rewardsData'
import { createStubOperations, type UserRecord } from '../src/contract/stubs/stubs'

afterEach(cleanup)
const allocation = (otherCents: number) => ({ generalCents: 0, supermarketCents: 0, voucherCents: 0, cashCents: 0, otherCents })

test.each([[0, 0, 0], [499, 0, 0], [500, 200, 1], [1500, 500, 5], [3500, 1000, 10]])('tier %s has the requested voucher and cashback', (points, voucherCents, cashbackPercent) => {
  expect(tierFor(points).current).toMatchObject({ voucherCents, cashbackPercent })
})

test('cashback reduces non voucher funding without changing voucher value', () => {
  expect(applyCashback({ ...allocation(20), generalCents: 200, voucherCents: 500 }, 50)).toEqual({ ...allocation(0), generalCents: 170, voucherCents: 500 })
  expect(() => applyCashback(allocation(0), 1)).toThrow()
})

test('receipt displays original amount, saved cashback and net paid, and supports legacy receipts', () => {
  const receipt = { transactionId: 'paid', merchantId: 'm2', merchantName: 'Stall', stallNumber: '1', centreId: 'Centre', amountCents: 1045, allocation: allocation(1045), pointsEarned: 15, at: Date.now(), simulated: true as const, cdcAppliedCents: 0, voucherAppliedCents: 0 }
  const view = render(<PaymentReceipt receipt={{ ...receipt, originalAmountCents: 1099, cashbackCents: 54, cashbackPercent: 5, membershipTier: 'Gold' }} onHome={() => {}} />)
  expect(screen.getByText('Gold cashback applied (5%)')).toBeTruthy()
  expect(screen.getByText('−SGD 0.54')).toBeTruthy()
  expect(screen.getByText('SGD 10.99')).toBeTruthy()
  view.rerender(<PaymentReceipt receipt={receipt} onHome={() => {}} />)
  expect(screen.queryByText(/cashback/)).toBeNull()
})

test('local purchases deduct cashback immediately and issue skipped tiers only once', async () => {
  const record: UserRecord = { walletGeneralCents: 10000, walletSupermarketCents: 0, pointsBalance: 3500, vouchers: [], progress: [], receipts: [], transactions: [{ transactionId: 'seed', merchantId: 'm2', amountCents: 100, allocation: allocation(100), pointsEarned: 3500, at: Date.now() }] }
  const store = new Map([['owner', record]])
  const ops = createStubOperations({ auth: { currentUser: { uid: 'owner' } }, store })
  const input = { requestId: 'one', payload: { merchantId: 'm2', amountCents: 1000, cashbackCents: 100, allocation: allocation(900) } }
  const first = await ops.commitSimulatedPurchase(input)
  expect(first.ok).toBe(true)
  expect(await ops.commitSimulatedPurchase(input)).toEqual(first)
  expect(store.get('owner')?.receipts[0]).toMatchObject({ amountCents: 900, originalAmountCents: 1000, cashbackCents: 100 })
  expect(store.get('owner')?.vouchers.map(value => value.valueCents)).toEqual([200, 500, 1000])
  expect(await ops.commitSimulatedPurchase({ ...input, requestId: 'forged', payload: { ...input.payload, cashbackCents: 200, allocation: allocation(800) } })).toMatchObject({ ok: false, error: { kind: 'conflict' } })
})
