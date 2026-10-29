// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import QrRedemptionProgress from '../src/features/qrpayment/QrRedemptionProgress'
const mocks = vi.hoisted(() => ({ read: vi.fn(), animate: vi.fn() }))
vi.mock('../src/lib/firebase', () => ({ auth: { currentUser: { uid: 'owner' } } }))
vi.mock('../src/features/qrpayment/transactionService', () => ({ readPersistedReceipt: mocks.read }))
vi.mock('lottie-web/build/player/lottie_light', () => ({ default: { loadAnimation: mocks.animate } }))
const props = { message: 'Waiting for the merchant.', onBack: vi.fn(), onClose: vi.fn(), returnLabel: 'Return to Wallet', transactionId: 'transaction' }
beforeEach(() => { vi.clearAllMocks(); mocks.animate.mockReturnValue({ addEventListener: vi.fn(), destroy: vi.fn(), goToAndStop: vi.fn(), goToAndPlay: vi.fn() }) })
afterEach(cleanup)

test.each([
  ['processing', 'Processing payment', 'MoneyTransferAnimation'],
  ['success', 'Payment successful', 'PaySuccessAnimation'],
  ['failure', 'Payment not completed', 'PaymentFailedAnimation'],
  ['unavailable', 'Payment status unavailable', 'PaymentFailedAnimation'],
] as const)('QR %s uses the existing payment animation', async (state, heading, asset) => {
  render(<QrRedemptionProgress {...props} state={state} />)
  await screen.findByRole('heading', { name: heading })
  expect(mocks.animate).toHaveBeenLastCalledWith(expect.objectContaining({ path: expect.stringContaining(asset), loop: state === 'processing' }))
  if (state === 'processing') fireEvent.click(screen.getByRole('button', { name: 'Cancel QR' }))
  else if (state !== 'success') fireEvent.click(screen.getByRole('button', { name: 'Back to QR' }))
  expect(mocks.read).not.toHaveBeenCalled()
})

test('success opens only the confirmed owner receipt and returns to its original destination', async () => {
  mocks.read.mockResolvedValue({ transactionId: 'transaction', merchantName: 'Market Pantry Supermarket', stallNumber: '01', centreId: 'c1', amountCents: 500, allocation: { generalCents: 0, supermarketCents: 0, voucherCents: 500, otherCents: 0, cashCents: 0 }, voucherAppliedCents: 500, cdcAppliedCents: 0, pointsEarned: 7, at: Date.now(), simulated: true })
  render(<QrRedemptionProgress {...props} state="success" />)
  await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'View receipt' })))
  expect(mocks.read).toHaveBeenCalledWith('owner', 'transaction')
  expect(screen.getByRole('region', { name: 'Digital receipt' }).textContent).toContain('Market Pantry Supermarket')
  fireEvent.click(screen.getByRole('button', { name: 'Return to Wallet' }))
  expect(props.onClose).toHaveBeenCalledOnce()
})

test('receipt failure preserves success and lets the user retry its read without another purchase', async () => {
  mocks.read.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(null)
  render(<QrRedemptionProgress {...props} state="success" />)
  await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'View receipt' })))
  expect(screen.getByRole('heading', { name: 'Payment successful' })).toBeTruthy()
  expect(screen.getByRole('status').textContent).toContain('receipt could not be loaded')
  expect(screen.getByRole('button', { name: 'Return to Wallet' })).toBeTruthy()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'View receipt' })))
  expect(mocks.read).toHaveBeenCalledTimes(2)
  expect(screen.getByRole('status').textContent).toContain('receipt is unavailable')
})
