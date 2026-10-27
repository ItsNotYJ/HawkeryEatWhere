import { beforeEach, expect, test, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ get: vi.fn(), owner: vi.fn() }))
vi.mock('../src/lib/firestore', () => ({ db: {} }))
vi.mock('../src/features/qrpayment/cdcWalletService', () => ({ usesRealPayments: false, requireOwner: mocks.owner, timestampMs: (value: number) => value }))
vi.mock('firebase/firestore', () => ({ collection: vi.fn(), doc: (...path: unknown[]) => path, getDoc: mocks.get, getDocs: vi.fn(), orderBy: vi.fn(), query: vi.fn() }))
import { readPersistedReceipt } from '../src/features/qrpayment/transactionService'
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
