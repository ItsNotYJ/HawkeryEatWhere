// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import PointsHistory from '../src/features/rewards/PointsHistory'
import type { PointsEntry } from '../src/features/rewards/rewardsData'
const mocks = vi.hoisted(() => ({ receipt: vi.fn() }))
vi.mock('../src/lib/firebase', () => ({ auth: { currentUser: { uid: 'history-owner' } } }))
vi.mock('../src/features/qrpayment/transactionService', () => ({ readPersistedReceipt: mocks.receipt }))
const purchase: PointsEntry = { id: 'event123', reason: 'Purchase at Uncle Lim Chicken Rice', delta: 15, at: Date.now(), source: { kind: 'purchase', id: 'receipt123' }, balanceAfter: 100 }
beforeEach(() => { mocks.receipt.mockReset().mockResolvedValue({ transactionId: 'receipt123', merchantName: 'Uncle Lim Chicken Rice', at: Date.now(), amountCents: 1000, allocation: { generalCents: 0, supermarketCents: 0, voucherCents: 0, otherCents: 1000, cashCents: 0 }, cdcAppliedCents: 0, voucherAppliedCents: 0, pointsEarned: 15, pointsBalanceBefore: 85, pointsBalanceAfter: 100 }) })
afterEach(cleanup)

test('purchase activity opens the authenticated owner receipt and returns to its history', async () => {
  render(<PointsHistory history={[purchase]} vouchers={[]} />)
  const row = screen.getByRole('button', { name: /Purchase at Uncle Lim/ })
  expect(row.textContent).not.toContain('event123')
  row.focus()
  fireEvent.click(row)
  await screen.findByText('Uncle Lim Chicken Rice')
  expect(mocks.receipt).toHaveBeenCalledWith('history-owner', 'receipt123')
  expect(screen.queryByText('100 pts')).toBeNull()
  expect(screen.queryByText('Date, Singapore time')).toBeNull()
  expect(screen.queryByText('Points', { exact: true })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Return to Points' })).toBeNull()
  expect(screen.getByText('85 + 15 = 100')).toBeTruthy()
  expect(screen.getByRole('dialog').querySelectorAll('button')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Back to Points' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(row)
})

test('failed receipt retrieval provides a retry and never invents a receipt', async () => {
  mocks.receipt.mockRejectedValueOnce(new Error('Offline'))
  render(<PointsHistory history={[purchase]} vouchers={[]} />)
  fireEvent.click(screen.getByRole('button', { name: /Purchase at Uncle Lim/ }))
  await screen.findByText('The receipt could not be loaded. Please retry.')
  fireEvent.click(screen.getByRole('button', { name: 'Retry receipt' }))
  await screen.findByText('Uncle Lim Chicken Rice')
  expect(mocks.receipt).toHaveBeenCalledTimes(2)
})

test('redemption activity uses stored voucher cost and current status', () => {
  const now = Date.now()
  render(<PointsHistory history={[{ id: 'redeem', reason: 'Redeemed $10 FairPrice Voucher', delta: -2400, at: now, source: { kind: 'voucher', id: 'owned' } }]} vouchers={[{ voucherId: 'owned', rewardId: 'r_fairprice_10', title: '$10 FairPrice Voucher', costPoints: 2400, faceValueCents: 1000, status: 'used', issuedAt: now, expiresAt: now + 86400000 }]} />)
  fireEvent.click(screen.getByRole('button', { name: /Redeemed/ }))
  expect(screen.getByText('used')).toBeTruthy()
  expect(screen.getByText('2,400')).toBeTruthy()
  expect(mocks.receipt).not.toHaveBeenCalled()
})
