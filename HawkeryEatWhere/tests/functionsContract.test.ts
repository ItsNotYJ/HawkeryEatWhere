import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import fc from 'fast-check'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { connectAuthEmulator, signInAnonymously, signOut, type Auth } from 'firebase/auth'
import { connectFunctionsEmulator, getFunctions, httpsCallable, type Functions } from 'firebase/functions'
import { doc, getDoc, setDoc } from 'firebase/firestore'
import type { CrossFeatureOperations, OperationResult } from '../src/contract/featureInterfaces'
let rules: RulesTestEnvironment
let auth: Auth
let functions: Functions
let ops: CrossFeatureOperations
const backendRequire = createRequire(resolve('functions/package.json'))
const backend = backendRequire('./lib/functions/src/qrpayment.js') as typeof import('../functions/src/qrpayment')
const { getFirestore } = backendRequire('firebase-admin/firestore') as typeof import('firebase-admin/firestore')
beforeAll(async () => {
  vi.stubEnv('VITE_FIREBASE_API_KEY', 'demo-key')
  vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'demo-hawkeryeatwhere')
  const firebase = await import('../src/lib/firebase')
  if (!firebase.auth || !firebase.firebaseApp) throw new Error('Firebase test configuration failed.')
  auth = firebase.auth
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  functions = getFunctions(firebase.firebaseApp)
  connectFunctionsEmulator(functions, '127.0.0.1', 5001)
  ops = (await import('../src/contract/callable')).callableOperations
  rules = await initializeTestEnvironment({ projectId: 'demo-hawkeryeatwhere', firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') } })
  await signInAnonymously(auth)
}, 30000)
afterAll(async () => { if (auth) await signOut(auth); if (rules) await rules.cleanup(); vi.unstubAllEnvs() })
const allocation = (generalCents = 0) => ({ generalCents, supermarketCents: 0, voucherCents: 0, otherCents: 0, cashCents: 0 })
test('wallet link is idempotent, real purchases deduct exact CDC and credit points once', async () => {
  const link = httpsCallable<void, OperationResult<unknown>>(functions, 'linkHouseholdWallet')
  expect((await link()).data.ok).toBe(true)
  expect((await link()).data.ok).toBe(true)
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
  expect((await owner.collection('walletEvents').get()).size).toBe(1)
  await fc.assert(fc.asyncProperty(fc.integer({ min: 1, max: 100 }), async cents => {
    const before = (await owner.collection('wallet').doc('cdc').get()).data()!
    const pointsBefore = (await owner.collection('loyalty').doc('points').get()).data()?.pointsBalance ?? 0
    const input = { requestId: crypto.randomUUID(), payload: { merchantId: 'm2', amountCents: cents, allocation: allocation(cents) } }
    const first = await ops.commitSimulatedPurchase(input)
    expect(first.ok).toBe(true)
    expect(await ops.commitSimulatedPurchase(input)).toEqual(first)
    const wallet = (await owner.collection('wallet').doc('cdc').get()).data()!
    expect(wallet.generalCents).toBe(before.generalCents - cents)
    expect(wallet.supermarketCents).toBe(before.supermarketCents)
    expect((await owner.collection('loyalty').doc('points').get()).data()?.pointsBalance).toBe(pointsBefore + Math.floor(cents / 100))
    if (first.ok) {
      expect((await owner.collection('receipts').doc(first.result.transactionId).get()).data()?.cdcAppliedCents).toBe(cents)
      expect((await owner.collection('transactions').doc(first.result.transactionId).get()).exists).toBe(true)
    }
  }), { numRuns: 100 })
}, 60000)
test('real transaction rolls back all queued writes when progress fails', async () => {
  const owner = getFirestore().collection('users').doc('atomic-owner')
  await fc.assert(fc.asyncProperty(fc.integer({ min: 1, max: 10000 }), async cents => {
    const result = await backend.commitPurchase('atomic-owner', { requestId: crypto.randomUUID(), payload: { merchantId: 'm2', amountCents: cents, allocation: { ...allocation(), cashCents: cents } } }, async transaction => ({ apply: () => {
      transaction.set(owner.collection('progress').doc('step'), { completed: true })
      throw new Error('Injected progress write failure')
    } }))
    expect(result).toEqual({ ok: false, error: { kind: 'internal' } })
    for (const path of ['transactions', 'receipts', 'walletEvents', 'loyalty', 'pointEvents', 'progress', 'purchaseCommits']) expect((await owner.collection(path).get()).empty).toBe(true)
  }), { numRuns: 100 })
}, 60000)
test('real commit rejects missing auth, missing identifiers, category misuse and overdrafts', async () => {
  const payload = { merchantId: 'm2', amountCents: 100, allocation: allocation(100) }
  expect(await backend.commitPurchase(undefined, { requestId: 'x', payload })).toEqual({ ok: false, error: { kind: 'unauthenticated' } })
  expect(await ops.commitSimulatedPurchase({ requestId: '', payload })).toEqual({ ok: false, error: { kind: 'missing_request_id' } })
  expect(await ops.commitSimulatedPurchase({ requestId: crypto.randomUUID(), payload: { ...payload, allocation: { ...allocation(), supermarketCents: 100 } } })).toEqual({ ok: false, error: { kind: 'validation' } })
  expect(await backend.commitPurchase('empty-owner', { requestId: 'overdraw', payload })).toEqual({ ok: false, error: { kind: 'conflict' } })
  expect((await getFirestore().collection('users').doc('empty-owner').collection('transactions').get()).empty).toBe(true)
})
test('real commit consumes a voucher once and rejects subsequent use without extra records', async () => {
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
  await owner.collection('vouchers').doc('v1').set({ valueCents: 100, used: false })
  const payload = { merchantId: 'm2', amountCents: 100, allocation: { ...allocation(), voucherCents: 100 }, voucherId: 'v1' }
  expect((await ops.commitSimulatedPurchase({ requestId: crypto.randomUUID(), payload })).ok).toBe(true)
  const count = (await owner.collection('transactions').get()).size
  expect(await ops.commitSimulatedPurchase({ requestId: crypto.randomUUID(), payload })).toEqual({ ok: false, error: { kind: 'conflict' } })
  expect((await owner.collection('transactions').get()).size).toBe(count)
  expect((await owner.collection('vouchers').doc('v1').get()).data()?.used).toBe(true)
})
test('owner reads allowed, other user reads and all client writes denied', async () => {
  const owner = rules.authenticatedContext('rules-owner').firestore()
  const other = rules.authenticatedContext('other-owner').firestore()
  const anon = rules.unauthenticatedContext().firestore()
  for (const suffix of ['wallet/cdc', 'walletEvents/event', 'transactions/txn', 'receipts/txn', 'vouchers/v1']) {
    const path = `users/rules-owner/${suffix}`
    await rules.withSecurityRulesDisabled(async context => setDoc(doc(context.firestore(), path), { simulated: true }))
    await assertSucceeds(getDoc(doc(owner, path)))
    await assertFails(getDoc(doc(other, path)))
    await assertFails(getDoc(doc(anon, path)))
    await assertFails(setDoc(doc(owner, path), { simulated: true, generalCents: 999999 }))
  }
})
