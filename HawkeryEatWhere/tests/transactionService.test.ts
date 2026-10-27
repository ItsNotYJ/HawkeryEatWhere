import { beforeEach, expect, test, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ get: vi.fn(), owner: vi.fn() }))
vi.mock('../src/lib/firestore', () => ({ db: {} }))
vi.mock('../src/features/qrpayment/cdcWalletService', () => ({ usesRealPayments: false, requireOwner: mocks.owner, timestampMs: (value: number) => value }))
vi.mock('firebase/firestore', () => ({ collection: vi.fn(), doc: (...path: unknown[]) => path, getDoc: mocks.get, getDocs: vi.fn(), orderBy: vi.fn(), query: vi.fn() }))
import { readPersistedReceipt, readReceipt } from '../src/features/qrpayment/transactionService'
beforeEach(() => { vi.clearAllMocks(); mocks.owner.mockReset() })

test('persisted receipt lookup works with simulated payment mode without using local purchase state', async () => {
  mocks.get.mockResolvedValue({ exists: () => true, id: 'receipt1', data: () => ({ merchantName: 'Uncle Lim Chicken Rice', at: 1000 }) })
  expect(await readPersistedReceipt('owner', 'receipt1')).toMatchObject({ transactionId: 'receipt1', merchantName: 'Uncle Lim Chicken Rice', at: 1000 })
  expect(mocks.owner).toHaveBeenCalledWith('owner')
  expect(mocks.get).toHaveBeenCalledWith([{}, 'users', 'owner', 'receipts', 'receipt1'])
})

test('persisted receipt lookup preserves owner validation and missing record semantics', async () => {
  mocks.owner.mockImplementationOnce(() => { throw new Error('Owner mismatch') })
  await expect(readPersistedReceipt('other', 'receipt1')).rejects.toThrow('Owner mismatch')
  expect(mocks.get).not.toHaveBeenCalled()
  mocks.get.mockResolvedValue({ exists: () => false })
  expect(await readPersistedReceipt('owner', 'missing')).toBeNull()
})


test('a trusted voucher purchase receipt remains readable in local payment mode', async () => {
  mocks.get.mockResolvedValue({ exists: () => true, id: 'voucher-receipt', data: () => ({ voucherAppliedCents: 300, at: 1000 }) })
  expect(await readReceipt('owner', 'voucher-receipt')).toMatchObject({ transactionId: 'voucher-receipt', voucherAppliedCents: 300 })
})

test('new receipt snapshots retain their original points without reading the current balance', async () => {
  mocks.get.mockResolvedValueOnce({ exists: () => true, id: 'saved', data: () => ({ pointsEarned: 7, pointsBalanceBefore: 100, pointsBalanceAfter: 107, at: 1000 }) })
  expect(await readPersistedReceipt('owner', 'saved')).toMatchObject({ pointsBalanceBefore: 100, pointsBalanceAfter: 107 })
  expect(mocks.get).toHaveBeenCalledTimes(1)
})

test('older receipts recover historical points from their own purchase event', async () => {
  mocks.get.mockResolvedValueOnce({ exists: () => true, id: 'old', data: () => ({ pointsEarned: 7, at: 1000 }) })
    .mockResolvedValueOnce({ exists: () => true, data: () => ({ balanceAfter: 207 }) })
  expect(await readPersistedReceipt('owner', 'old')).toMatchObject({ pointsBalanceBefore: 200, pointsBalanceAfter: 207 })
  expect(mocks.get).toHaveBeenLastCalledWith([{}, 'users', 'owner', 'pointEvents', 'old'])
})

test.each([undefined, -1, 6, 7.5])('missing or invalid historical balance %s never invents total points', async balanceAfter => {
  mocks.get.mockResolvedValueOnce({ exists: () => true, id: 'old', data: () => ({ pointsEarned: 7, at: 1000 }) })
    .mockResolvedValueOnce({ exists: () => balanceAfter !== undefined, data: () => ({ balanceAfter }) })
  expect((await readPersistedReceipt('owner', 'old'))?.pointsBalanceAfter).toBeUndefined()
})

test('failed historical points retrieval still returns the committed receipt', async () => {
  mocks.get.mockResolvedValueOnce({ exists: () => true, id: 'old', data: () => ({ pointsEarned: 7, at: 1000 }) })
    .mockRejectedValueOnce(new Error('Offline'))
  expect(await readPersistedReceipt('owner', 'old')).toMatchObject({ transactionId: 'old', pointsEarned: 7 })
})
