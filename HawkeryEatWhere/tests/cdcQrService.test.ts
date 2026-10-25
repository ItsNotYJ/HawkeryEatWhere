import { expect, test, vi } from 'vitest'
import { watchCdcQr } from '../src/features/qrpayment/cdcQrService'

const { subscribe, unsubscribe } = vi.hoisted(() => ({ subscribe: vi.fn(), unsubscribe: vi.fn() }))
vi.mock('firebase/firestore', () => ({ doc: () => 'owner-active-qr', onSnapshot: subscribe }))
vi.mock('../src/lib/firebase', () => ({ auth: null, firebaseApp: null }))
vi.mock('../src/lib/firestore', () => ({ db: {} }))
vi.mock('../src/features/qrpayment/cdcWalletService', () => ({ usesRealPayments: true, requireOwner: vi.fn() }))

test('QR subscriptions ignore old cached records and receive server metadata confirmation and redemption', () => {
  subscribe.mockReturnValue(unsubscribe)
  const update = vi.fn(), error = vi.fn()
  const stop = watchCdcQr('owner', update, error)
  expect(subscribe).toHaveBeenCalledWith('owner-active-qr', { includeMetadataChanges: true }, expect.any(Function), error)
  const notify = subscribe.mock.calls[0][2]
  const snapshot = (token: string, status: string, fromCache: boolean) => ({ exists: () => true, data: () => ({ token, status }), metadata: { fromCache } })
  notify(snapshot('old-token', 'pending', true))
  notify(snapshot('old-token', 'redeemed', true))
  expect(update).not.toHaveBeenCalled()
  notify(snapshot('new-token', 'pending', false))
  notify(snapshot('new-token', 'redeemed', false))
  expect(update.mock.calls).toEqual([[{ token: 'new-token', status: 'pending' }], [{ token: 'new-token', status: 'redeemed' }]])
  stop()
  expect(unsubscribe).toHaveBeenCalledOnce()
})
