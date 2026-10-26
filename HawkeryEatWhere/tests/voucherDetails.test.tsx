// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import VoucherDetails from '../src/features/rewards/VoucherDetails'
import type { WalletVoucher } from '../src/features/rewards/rewardsData'
const mocks = vi.hoisted(() => ({ create: vi.fn(), cancel: vi.fn(), watch: vi.fn(), image: vi.fn(), receipt: vi.fn() }))
vi.mock('../src/features/rewards/voucherPaymentService', () => ({ createVoucherQr: mocks.create, cancelVoucherQr: mocks.cancel, watchVoucherQr: mocks.watch }))
vi.mock('../src/lib/firebase', () => ({ auth: { currentUser: { uid: 'owner' } }, firebaseApp: null }))
vi.mock('lottie-web/build/player/lottie_light', () => ({ default: { loadAnimation: vi.fn(() => ({ addEventListener: vi.fn(), destroy: vi.fn(), goToAndStop: vi.fn(), goToAndPlay: vi.fn() })) } }))
vi.mock('../src/features/qrpayment/transactionService', () => ({ readPersistedReceipt: mocks.receipt }))
vi.mock('qrcode', () => ({ default: { toDataURL: mocks.image } }))
const voucher: WalletVoucher = { voucherId: 'owned', rewardId: 'r_fairprice_5', title: '$5 FairPrice Voucher', faceValueCents: 500, costPoints: 500, issuedAt: Date.now(), expiresAt: Date.now() + 86400000, status: 'available' }
beforeEach(() => {
  mocks.create.mockReset().mockResolvedValue({ token: 'a'.repeat(64), amountCents: 500, title: voucher.title, expiresAt: Date.now() + 180000 })
  mocks.cancel.mockReset().mockResolvedValue(null)
  mocks.watch.mockReset().mockReturnValue(vi.fn())
  mocks.receipt.mockReset().mockResolvedValue({ transactionId: 'receipt', merchantName: 'Market Pantry Supermarket', at: Date.now(), amountCents: 500, allocation: { generalCents: 0, supermarketCents: 0, voucherCents: 500, otherCents: 0, cashCents: 0 }, cdcAppliedCents: 0, voucherAppliedCents: 500, pointsEarned: 7, pointsBalanceBefore: 200, pointsBalanceAfter: 207 })
  mocks.image.mockReset().mockResolvedValue('data:image/png;base64,test')
})
afterEach(() => { cleanup(); vi.useRealTimers() })

test('redemption authorizes one owner voucher, shows QR, watches completion and removes the code', async () => {
  const used = vi.fn()
  render(<VoucherDetails voucher={voucher} onClose={vi.fn()} onUsed={used} />)
  expect(mocks.create).not.toHaveBeenCalled()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Redeem Voucher' })))
  expect(mocks.create).toHaveBeenCalledWith('owned')
  expect(mocks.image).toHaveBeenCalledWith(`HEW-VOUCHER:v1:${'a'.repeat(64)}`, expect.objectContaining({ margin: 4 }))
  expect(screen.getByRole('heading', { name: 'Supermarket voucher QR' })).toBeTruthy()
  expect(screen.getByRole('img', { name: /QR code/ })).toBeTruthy()
  await act(async () => mocks.watch.mock.calls[0][3]('redeemed'))
  expect(used).toHaveBeenCalledOnce()
  expect(screen.queryByRole('img', { name: /QR code/ })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Regenerate QR' })).toBeNull()
})

test('closing cancels authorization and ignores late generation results', async () => {
  let finish: (value: unknown) => void = () => {}
  mocks.create.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const view = render(<VoucherDetails voucher={voucher} onClose={vi.fn()} onUsed={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Redeem Voucher' }))
  view.unmount()
  await act(async () => finish({ token: 'b'.repeat(64), amountCents: 500, expiresAt: Date.now() + 180000 }))
  expect(mocks.cancel).toHaveBeenCalledWith('b'.repeat(64))
  expect(mocks.image).not.toHaveBeenCalled()
})

test('disconnection hides authorization and a replacement code can retry', async () => {
  render(<VoucherDetails voucher={voucher} onClose={vi.fn()} onUsed={vi.fn()} />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Redeem Voucher' })))
  await act(async () => mocks.watch.mock.calls[0][4]())
  expect(screen.queryByRole('img', { name: /QR code/ })).toBeNull()
  expect(screen.getByRole('status').textContent).toContain('disconnected')
  fireEvent.click(await screen.findByRole('button', { name: 'Back to QR' }))
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Regenerate QR' })))
  expect(screen.getByRole('img', { name: /QR code/ })).toBeTruthy()
})

test('expired authorization hides QR and can generate another code', async () => {
  vi.useFakeTimers()
  render(<VoucherDetails voucher={voucher} onClose={vi.fn()} onUsed={vi.fn()} />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Redeem Voucher' })))
  act(() => { vi.advanceTimersByTime(181000) })
  expect(screen.queryByRole('img', { name: /QR code/ })).toBeNull()
  expect(screen.getByRole('status').textContent).toContain('QR code expired.')
})


test('QR generation replaces artwork inside the existing banner and keeps errors retryable', async () => {
  let reject: (reason: Error) => void = () => {}
  mocks.create.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail }))
  render(<VoucherDetails voucher={voucher} onClose={vi.fn()} onUsed={vi.fn()} />)
  const dialog = screen.getByRole('dialog')
  expect(dialog.querySelector('.voucher-artwork')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Redeem Voucher' }))
  expect(screen.getByRole('dialog')).toBe(dialog)
  expect(dialog.classList.contains('voucher-qr-screen')).toBe(false)
  expect(dialog.querySelector('.voucher-artwork')).toBeNull()
  expect(screen.getByRole('region', { name: 'Supermarket voucher QR' })).toBeTruthy()
  const button = screen.getByRole('button', { name: 'Generating QR…' })
  expect(button.querySelector('.rewards-button-spinner')).toBeTruthy()
  expect(button.getAttribute('aria-busy')).toBe('true')
  await act(async () => reject(new Error('Service unavailable')))
  expect(screen.getByRole('status').textContent).toBe('Service unavailable')
  expect(screen.getByRole('dialog')).toBe(dialog)
  expect(screen.getByRole('heading', { name: voucher.title })).toBeTruthy()
  fireEvent.click(await screen.findByRole('button', { name: 'Back to QR' }))
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Regenerate QR' })))
  expect(screen.getByRole('region', { name: 'Supermarket voucher QR' }).querySelector('img')).toBeTruthy()
})

test('supermarket scan waits for approval and only confirmed consumption shows success', async () => {
  const used = vi.fn()
  render(<VoucherDetails voucher={voucher} onClose={vi.fn()} onUsed={used} />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Redeem Voucher' })))
  expect(screen.getByText('Expires in 180 seconds. Redeem once.')).toBeTruthy()
  const notify = mocks.watch.mock.calls[0][3]
  await act(async () => notify('scanned'))
  await screen.findByRole('heading', { name: 'Processing payment' })
  expect(screen.queryByRole('img', { name: /QR code/ })).toBeNull()
  expect(used).not.toHaveBeenCalled()
  await act(async () => notify('redeemed', 'receipt'))
  await screen.findByRole('heading', { name: 'Payment successful' })
  expect(screen.getByRole('button', { name: 'View receipt' })).toBeTruthy()
  expect(used).toHaveBeenCalledOnce()
})

test('supermarket rejection shows a failure animation without marking the voucher used', async () => {
  const used = vi.fn()
  render(<VoucherDetails voucher={voucher} onClose={vi.fn()} onUsed={used} />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Redeem Voucher' })))
  await act(async () => mocks.watch.mock.calls[0][3]('failed'))
  await screen.findByRole('heading', { name: 'Payment not completed' })
  expect(used).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Back to QR' }))
  expect(screen.getByRole('button', { name: 'Regenerate QR' })).toBeTruthy()
})

test('notifications from a replaced supermarket authorization cannot report success for the new code', async () => {
  const used = vi.fn()
  render(<VoucherDetails voucher={voucher} onClose={vi.fn()} onUsed={used} />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Redeem Voucher' })))
  const oldNotify = mocks.watch.mock.calls[0][3]
  const oldError = mocks.watch.mock.calls[0][4]
  mocks.create.mockResolvedValueOnce({ token: 'b'.repeat(64), amountCents: 500, title: voucher.title, expiresAt: Date.now() + 180000 })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Regenerate QR' })))
  await act(async () => { oldNotify('redeemed', 'old-receipt'); oldError() })
  expect(used).not.toHaveBeenCalled()
  expect(screen.getByRole('img', { name: /QR code/ })).toBeTruthy()
  expect(screen.queryByRole('heading', { name: 'Payment successful' })).toBeNull()
})


test('supermarket receipt retains only the banner close button and shows historical total points', async () => {
  const close = vi.fn()
  render(<VoucherDetails voucher={voucher} onClose={close} onUsed={vi.fn()} />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Redeem Voucher' })))
  await act(async () => mocks.watch.mock.calls[0][3]('redeemed', 'receipt'))
  fireEvent.click(await screen.findByRole('button', { name: 'View receipt' }))
  await screen.findByRole('region', { name: 'Digital receipt' })
  expect(screen.getByText('200 + 7 = 207')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Return to vouchers' })).toBeNull()
  expect(screen.getByRole('dialog').querySelectorAll('button')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Back to vouchers' }))
  expect(close).toHaveBeenCalledOnce()
})
