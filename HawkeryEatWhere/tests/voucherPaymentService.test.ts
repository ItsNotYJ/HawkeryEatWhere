import { beforeEach, expect, test, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ read: vi.fn(), call: vi.fn(), watch: vi.fn() }))
vi.mock('../src/lib/firebase', () => ({ auth: { currentUser: { uid: 'owner' } }, firebaseApp: {} }))
vi.mock('../src/lib/firestore', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({ collection: (...path: unknown[]) => path, doc: (...path: unknown[]) => path, getDocsFromServer: mocks.read, onSnapshot: mocks.watch }))
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: (_functions: unknown, name: string) => (data: unknown) => mocks.call(name, data) }))
import { loadGeneralVouchers, redeemVoucherQr, watchVoucherQr } from '../src/features/rewards/voucherPaymentService'
import { decodeVoucherQr } from '../src/features/rewards/voucherQrPayload'
beforeEach(() => { vi.clearAllMocks() })

test('checkout lists only available owner general vouchers with saved values', async () => {
  const voucher = { rewardId: 'r_hew_5', title: '$5 HawkeryEatWhere Voucher', valueCents: 500, issuedAt: 1, expiry: Date.now() + 60000, used: false }
  const data = [voucher, { ...voucher, rewardId: 'r_fairprice_5' }, { ...voucher, used: true }, { ...voucher, expiry: 1 }, { ...voucher, valueCents: -1 }, { ...voucher, rewardId: 'unknown' }]
  mocks.read.mockResolvedValue({ docs: data.map((value, index) => ({ id: String(index), data: () => value })) })
  expect(await loadGeneralVouchers('owner')).toEqual([expect.objectContaining({ voucherId: '0', faceValueCents: 500, status: 'available' })])
  expect(mocks.read).toHaveBeenCalledWith([{}, 'users', 'owner', 'vouchers'])
  await expect(loadGeneralVouchers('another')).rejects.toThrow('Sign in')
  mocks.read.mockRejectedValue(new Error('offline'))
  await expect(loadGeneralVouchers('owner')).rejects.toThrow('offline')
})

test('voucher QR rejects foreign payloads, plaintext values and malformed tokens', () => {
  expect(decodeVoucherQr(`HEW-VOUCHER:v1:${'a'.repeat(64)}`)).toBe('a'.repeat(64))
  for (const raw of [`HEW-CDC-PAY:v1:${'a'.repeat(64)}`, 'HEW-VOUCHER:v1:500', 'HEW-MERCHANT:m1', `HEW-VOUCHER:v1:${'a'.repeat(65)}`]) expect(decodeVoucherQr(raw)).toBeNull()
})

test('redemption requires a committed server result and maps authorization errors', async () => {
  mocks.call.mockResolvedValueOnce({ data: { ok: false, error: { kind: 'conflict' } } })
  await expect(redeemVoucherQr('token')).rejects.toThrow('not redeemed')
  mocks.call.mockResolvedValueOnce({ data: { ok: true, result: { transactionId: 'receipt' } } })
  expect(await redeemVoucherQr('token')).toEqual({ transactionId: 'receipt' })
  expect(mocks.call).toHaveBeenLastCalledWith('redeemVoucherQr', { token: 'token' })
  mocks.call.mockRejectedValueOnce({ code: 'functions/permission-denied' })
  await expect(redeemVoucherQr('token')).rejects.toThrow('merchant access')
})

test('voucher watcher ignores cache, reports replacement and used state and rejects foreign owners', () => {
  const update = vi.fn(), error = vi.fn()
  mocks.watch.mockReturnValue(vi.fn())
  watchVoucherQr('owner', 'voucher', 'token', update, error)
  const listener = mocks.watch.mock.calls[0][2]
  listener({ metadata: { fromCache: true }, data: () => ({ used: true }) })
  expect(update).not.toHaveBeenCalled()
  listener({ metadata: { fromCache: false }, data: () => ({ used: true, transactionId: 'receipt' }) })
  expect(update).toHaveBeenLastCalledWith('redeemed', 'receipt')
  listener({ metadata: { fromCache: false }, data: () => ({ qrToken: 'replacement' }) })
  expect(update).toHaveBeenLastCalledWith('replaced')
  listener({ metadata: { fromCache: false }, data: () => ({ qrToken: 'token', qrStatus: 'scanned' }) })
  expect(update).toHaveBeenLastCalledWith('scanned')
  listener({ metadata: { fromCache: false }, data: () => ({ qrToken: 'token', qrStatus: 'failed' }) })
  expect(update).toHaveBeenLastCalledWith('failed')
  expect(() => watchVoucherQr('another', 'voucher', 'token', update, error)).toThrow('Sign in')
})
