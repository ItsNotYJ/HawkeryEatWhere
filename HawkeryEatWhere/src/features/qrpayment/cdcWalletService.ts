import { collection, doc, getDocFromServer, getDocs, orderBy, query } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { auth, firebaseApp } from '../../lib/firebase'
import { db } from '../../lib/firestore'
import { stubStore } from '../../contract/stubs/stubs'
import type { OperationResult } from '../../contract/featureInterfaces'
import type { CdcWallet, WalletEvent } from './models'
export const usesRealPayments = ['true', '1'].includes(import.meta.env.VITE_USE_REAL_FUNCTIONS)
const demoWallets = new Map<string, CdcWallet>()
const demoWalletSeed = { generalCents: 30_000, supermarketCents: 30_000 }
/** Requires the requested owner to match the current authenticated session. */
export function requireOwner(uid: string): void {
  if (!uid || auth?.currentUser?.uid !== uid) throw new Error('Sign in to access your payment records.')
}
/** Converts Firestore timestamps and callable timestamp objects to milliseconds. */
export function timestampMs(value: unknown): number {
  if (typeof value === 'number') return value
  if (value && typeof value === 'object') {
    if ('toMillis' in value && typeof value.toMillis === 'function') return value.toMillis()
    if ('_seconds' in value) return Number(value._seconds) * 1000
    if ('seconds' in value) return Number(value.seconds) * 1000
  }
  throw new Error('Payment record has an invalid date.')
}
/** Reads the owner wallet from the server, null means unlinked. Network and retrieval errors propagate without cached balances. */
export async function readWallet(uid: string): Promise<CdcWallet | null> {
  requireOwner(uid)
  if (!usesRealPayments) {
    const wallet = demoWallets.get(uid)
    const record = stubStore.get(uid)
    return wallet && wallet.linked !== false ? { ...wallet, generalCents: record?.walletGeneralCents ?? 0, supermarketCents: record?.walletSupermarketCents ?? 0 } : null
  }
  if (!db) throw new Error('Firebase is unavailable.')
  const snapshot = await getDocFromServer(doc(db, 'users', uid, 'wallet', 'cdc'))
  if (!snapshot.exists()) return null
  const data = snapshot.data()
  if (data.linked === false) return null
  return { ...data, generalExpiry: timestampMs(data.generalExpiry), supermarketExpiry: timestampMs(data.supermarketExpiry) } as CdcWallet
}
/** Links through the trusted callable, stub mode is explicitly temporary and local. Failure returns a typed error. */
export async function linkHouseholdWallet(): Promise<OperationResult<CdcWallet>> {
  const uid = auth?.currentUser?.uid
  if (!uid) return { ok: false, error: { kind: 'unauthenticated' } }
  try {
    if (usesRealPayments) {
      if (!firebaseApp) throw new Error('Firebase is unavailable.')
      const response = await httpsCallable<void, OperationResult<CdcWallet>>(getFunctions(firebaseApp), 'linkHouseholdWallet')()
      if (!response.data.ok) return response.data
      const wallet = response.data.result
      return { ok: true, result: { ...wallet, generalExpiry: timestampMs(wallet.generalExpiry), supermarketExpiry: timestampMs(wallet.supermarketExpiry) } }
    }
    // ponytail, this local stub is not a trust boundary and resets on reload. Use the real callable for persisted data.
    const existing = demoWallets.get(uid)
    if (existing) {
      existing.linked = true
      const record = stubStore.get(uid)
      if (record) record.walletLinked = true
      return { ok: true, result: (await readWallet(uid))! }
    }
    const expiry = Date.now() + 365 * 86400000
    const wallet: CdcWallet = { ...demoWalletSeed, generalExpiry: expiry, supermarketExpiry: expiry, householdId: `demo-${uid}`, simulated: true }
    const record = stubStore.get(uid) ?? { walletGeneralCents: 0, walletSupermarketCents: 0, pointsBalance: 0, transactions: [], receipts: [], vouchers: [], progress: [] }
    stubStore.set(uid, { ...record, vouchers: [...record.vouchers, { voucherId: 'demo-meal', rewardId: 'demo-meal', costPoints: 0, valueCents: 100 }], walletGeneralCents: wallet.generalCents, walletSupermarketCents: wallet.supermarketCents })
    demoWallets.set(uid, wallet)
    return { ok: true, result: wallet }
  } catch { return { ok: false, error: { kind: 'internal' } } }
}
/** Unlinks the current owner through a trusted callable. Balances remain available for relinking, failures return a typed error. */
export async function unlinkHouseholdWallet(): Promise<OperationResult<null>> {
  const uid = auth?.currentUser?.uid
  if (!uid) return { ok: false, error: { kind: 'unauthenticated' } }
  try {
    if (usesRealPayments) {
      if (!firebaseApp) throw new Error('Firebase is unavailable.')
      return (await httpsCallable<void, OperationResult<null>>(getFunctions(firebaseApp), 'unlinkHouseholdWallet')()).data
    }
    const wallet = demoWallets.get(uid)
    if (wallet) wallet.linked = false
    const record = stubStore.get(uid)
    if (record) record.walletLinked = false
    return { ok: true, result: null }
  } catch { return { ok: false, error: { kind: 'internal' } } }
}
/** Lists owner credit and deduction events in newest first order. Retrieval errors propagate. */
export async function listWalletEvents(uid: string): Promise<WalletEvent[]> {
  requireOwner(uid)
  if (!usesRealPayments) {
    const wallet = demoWallets.get(uid)
    return wallet ? [
      ...(stubStore.get(uid)?.transactions ?? []).filter(t => t.allocation.generalCents + t.allocation.supermarketCents > 0).map(t => ({ id: t.transactionId, kind: 'deduction' as const, generalDeltaCents: -t.allocation.generalCents, supermarketDeltaCents: -t.allocation.supermarketCents, reason: t.transactionId, at: t.at ?? 0 })).reverse(),
      { id: 'link', kind: 'credit', generalDeltaCents: demoWalletSeed.generalCents, supermarketDeltaCents: demoWalletSeed.supermarketCents, reason: 'Simulated household linked', at: wallet.generalExpiry - 365 * 86400000 },
    ] : []
  }
  if (!db) throw new Error('Firebase is unavailable.')
  const snapshot = await getDocs(query(collection(db, 'users', uid, 'walletEvents'), orderBy('at', 'desc')))
  return snapshot.docs.map(d => ({ ...d.data(), id: d.id, at: timestampMs(d.data().at) }) as WalletEvent)
}
/** Identifies each expiry in the inclusive thirty day warning window. */
export function expiringSoon(wallet: CdcWallet, nowMs = Date.now()): { general: boolean; supermarket: boolean } {
  const soon = (expiry: number) => expiry >= nowMs && expiry - nowMs <= 30 * 86400000
  return { general: soon(wallet.generalExpiry), supermarket: soon(wallet.supermarketExpiry) }
}
