import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import fc from 'fast-check'
import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app'
import type { CdcQrPayment, CdcQrPreview } from '../src/features/qrpayment/cdcQrPayload'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { connectAuthEmulator, getAuth as getClientAuth, signInWithEmailAndPassword, signInAnonymously, signOut, type Auth } from 'firebase/auth'
import { connectFunctionsEmulator, getFunctions, httpsCallable, type Functions } from 'firebase/functions'
import { collection, getDocs, deleteDoc, doc, getDoc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore'
import { CHALLENGES } from '../src/features/trails/challengeSeed'
import { TRAILS } from '../src/features/trails/trailSeed'
import { trailStopPoints, trailTotalPoints } from '../src/features/trails/trailRewards'
import type { CrossFeatureOperations, OperationResult, ProgressEvent } from '../src/contract/featureInterfaces'
let rules: RulesTestEnvironment
let auth: Auth
let functions: Functions
let ops: CrossFeatureOperations
let merchantApp: FirebaseApp
let merchantAuth: Auth
let merchantFunctions: Functions
const backendRequire = createRequire(resolve('functions/package.json'))
const backend = backendRequire('./lib/functions/src/qrpayment.js') as typeof import('../functions/src/qrpayment')
const { getFirestore, Timestamp } = backendRequire('firebase-admin/firestore') as typeof import('firebase-admin/firestore')
const { getAuth: getAdminAuth } = backendRequire('firebase-admin/auth') as typeof import('firebase-admin/auth')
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
  await Promise.all(CHALLENGES.map(challenge => getFirestore().collection('challenges').doc(challenge.id).set(challenge)))
  await signInAnonymously(auth)
  await getAdminAuth().createUser({ uid: 'cdc-main-admin', email: 'admin@email.com', password: 'EmulatorPassword123' })
  await getAdminAuth().setCustomUserClaims('cdc-main-admin', { cdcMerchant: true })
  merchantApp = initializeApp({ apiKey: 'demo-key', projectId: 'demo-hawkeryeatwhere' }, 'cdc-merchant-test')
  merchantAuth = getClientAuth(merchantApp)
  connectAuthEmulator(merchantAuth, 'http://127.0.0.1:9099', { disableWarnings: true })
  await signInWithEmailAndPassword(merchantAuth, 'admin@email.com', 'EmulatorPassword123')
  merchantFunctions = getFunctions(merchantApp)
  connectFunctionsEmulator(merchantFunctions, '127.0.0.1', 5001)
}, 30000)
afterAll(async () => { if (auth) await signOut(auth); if (merchantApp) await deleteApp(merchantApp); if (rules) await rules.cleanup(); vi.unstubAllEnvs() })
const allocation = (generalCents = 0) => ({ generalCents, supermarketCents: 0, voucherCents: 0, otherCents: 0, cashCents: 0 })
test('Trail check-ins complete once and grant the configured points reward', async () => {
  await signOut(auth)
  await signInAnonymously(auth)
  const uid = auth.currentUser!.uid
  const id = () => crypto.randomUUID().replaceAll('-', '')
  const advance = (requestId: string, event: ProgressEvent) =>
    ops.advanceChallengeTrailProgress({
      requestId,
      payload: { event },
    })

  expect(await advance(id(), { kind: 'trail_start', trailId: 'trail-classics' })).toMatchObject({
    ok: true,
    result: { progressId: 'trail-classics', completed: false, rewardGranted: { kind: 'none' } },
  })

  const outside = await advance(id(), {
    kind: 'stop_checkin',
    trailId: 'trail-classics',
    stopId: 'stop-1',
    withinRadius: false,
  })
  expect(outside).toMatchObject({ ok: false, error: { kind: 'validation' } })

  for (const stopId of ['stop-1', 'stop-2']) {
    expect(await advance(id(), {
      kind: 'stop_checkin',
      trailId: 'trail-classics',
      stopId,
      withinRadius: true,
    })).toMatchObject({ ok: true, result: { completed: false, stopPointsGranted: trailStopPoints(TRAILS[0], stopId) } })
  }

  const completionId = id()
  const completed = await advance(completionId, {
    kind: 'stop_checkin',
    trailId: 'trail-classics',
    stopId: 'stop-3',
    withinRadius: true,
  })
  expect(completed).toMatchObject({
    ok: true,
    result: { progressId: 'trail-classics', completed: true, rewardGranted: { kind: 'none' }, stopPointsGranted: trailStopPoints(TRAILS[0], 'stop-3') },
  })
  expect(await advance(completionId, {
    kind: 'stop_checkin',
    trailId: 'trail-classics',
    stopId: 'stop-3',
    withinRadius: true,
  })).toEqual(completed)

  const owner = getFirestore().collection('users').doc(uid)
  expect((await owner.collection('userTrails').doc('trail-classics').get()).data()?.status).toBe('completed')
  expect((await owner.collection('loyalty').doc('points').get()).data()?.pointsBalance).toBe(trailTotalPoints(TRAILS[0]))
  expect((await owner.collection('pointEvents').get()).size).toBe(3)
  // Same day check ins count as one dining day. Coordinates are never stored.
  expect((await owner.collection('streak').doc('dining').get()).data()?.count).toBe(1)
  expect(JSON.stringify((await owner.collection('userTrails').doc('trail-classics').get()).data())).not.toMatch(/latitude|longitude/)
}, 30000)

test('a purchase at a qualifying stop centre completes that stop, other purchases leave the trail unchanged', async () => {
  await signOut(auth)
  await signInAnonymously(auth)
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
  expect((await httpsCallable<void, OperationResult<unknown>>(functions, 'linkHouseholdWallet')()).data.ok).toBe(true)
  const purchase = (merchantId: string) => ops.commitSimulatedPurchase({ requestId: crypto.randomUUID(), payload: { merchantId, amountCents: 100, allocation: allocation(100) } })

  // No active trail yet, so the purchase only advances the streak.
  expect((await purchase('m3')).ok).toBe(true)
  expect((await owner.collection('userTrails').get()).empty).toBe(true)

  expect((await ops.advanceChallengeTrailProgress({ requestId: crypto.randomUUID().replaceAll('-', ''), payload: { event: { kind: 'trail_start', trailId: 'trail-classics' } } })).ok).toBe(true)
  expect((await purchase('m2')).ok).toBe(true)
  expect((await owner.collection('userTrails').doc('trail-classics').get()).data()?.completedStopIds).toEqual([])
  const pointsBeforeStop = (await owner.collection('loyalty').doc('points').get()).data()?.pointsBalance ?? 0
  const stopPurchase = await purchase('m3')
  expect(stopPurchase.ok).toBe(true)
  expect((await owner.collection('userTrails').doc('trail-classics').get()).data()?.completedStopIds).toEqual(['stop-2'])
  expect((await owner.collection('userTrails').doc('trail-classics').get()).data()?.rewardedStopIds).toEqual(['stop-2'])
  if (stopPurchase.ok) {
    const awards = (await owner.collection('pointEvents').get()).docs.filter(record => record.id.startsWith(`progress_${stopPurchase.result.transactionId}_`)).map(record => record.data())
    expect(awards.filter(award => award.reason.startsWith('Trail stop'))).toMatchObject([{ points: trailStopPoints(TRAILS[0], 'stop-2') }])
    expect((await owner.collection('loyalty').doc('points').get()).data()?.pointsBalance).toBe(pointsBeforeStop + 1 + awards.reduce((total, award) => total + award.points, 0))
  }

  // The client cannot forge a purchase completion through the callable.
  expect(await ops.advanceChallengeTrailProgress({ requestId: crypto.randomUUID().replaceAll('-', ''), payload: { event: { kind: 'stop_purchase', trailId: 'trail-classics', centreId: 'Maxwell Food Centre' } } }))
    .toMatchObject({ ok: false, error: { kind: 'validation' } })
  // Later tests expect an unlinked wallet, so continue as a fresh user.
  await signOut(auth)
  await signInAnonymously(auth)
}, 30000)

test('wallet linking creates both balances once and rejects unauthenticated calls', async () => {
  const link = httpsCallable<unknown, OperationResult<unknown>>(functions, 'linkHouseholdWallet')
  const links = await Promise.all([link({ uid: 'forged-owner', generalCents: 99999999, supermarketCents: 99999999 }), link()])
  expect(links.every(response => response.data.ok)).toBe(true)
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
  expect((await owner.collection('wallet').doc('cdc').get()).data()).toMatchObject({ generalCents: 30000, supermarketCents: 30000, simulated: true })
  expect((await getFirestore().collection('users').doc('forged-owner').collection('wallet').doc('cdc').get()).exists).toBe(false)
  expect((await owner.collection('walletEvents').get()).size).toBe(1)
  await owner.collection('wallet').doc('cdc').update({ generalCents: 29900, supermarketCents: 29800 })
  const stored = (await owner.collection('wallet').doc('cdc').get()).data()!
  expect((await link()).data.ok).toBe(true)
  expect((await owner.collection('wallet').doc('cdc').get()).data()).toEqual(stored)
  expect((await owner.collection('walletEvents').get()).size).toBe(1)
  await signOut(auth)
  try {
    expect((await link()).data).toEqual({ ok: false, error: { kind: 'unauthenticated' } })
  } finally {
    await signInAnonymously(auth)
  }
})

test('wallet unlinking preserves balances, disables spending and relinks without new credits', async () => {
  const link = httpsCallable<void, OperationResult<unknown>>(functions, 'linkHouseholdWallet')
  const unlink = httpsCallable<unknown, OperationResult<null>>(functions, 'unlinkHouseholdWallet')
  expect((await link()).data.ok).toBe(true)
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
  await owner.collection('wallet').doc('cdc').update({ generalCents: 12500, supermarketCents: 4500 })
  expect((await unlink({ uid: 'forged-owner' })).data).toEqual({ ok: true, result: null })
  expect((await unlink()).data.ok).toBe(true)
  expect((await owner.collection('wallet').doc('cdc').get()).data()).toMatchObject({ generalCents: 12500, supermarketCents: 4500, linked: false })
  expect(await backend.commitPurchase(auth.currentUser!.uid, { requestId: crypto.randomUUID(), payload: { merchantId: 'm2', amountCents: 100, allocation: allocation(100) } })).toEqual({ ok: false, error: { kind: 'conflict' } })
  expect((await link()).data.ok).toBe(true)
  expect((await owner.collection('wallet').doc('cdc').get()).data()).toMatchObject({ generalCents: 12500, supermarketCents: 4500, linked: true })
  expect((await owner.collection('walletEvents').get()).size).toBe(1)
  await signOut(auth)
  try { expect((await unlink()).data).toEqual({ ok: false, error: { kind: 'unauthenticated' } }) }
  finally { await signInAnonymously(auth) }
})

test('real purchases deduct exact CDC and credit points once', async () => {
  const link = httpsCallable<void, OperationResult<unknown>>(functions, 'linkHouseholdWallet')
  expect((await link()).data.ok).toBe(true)
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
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
    // A purchase can also complete a purchase challenge, whose bonus is recorded as its own point event.
    const bonus = first.ok
      ? (await owner.collection('pointEvents').get()).docs
        .filter(d => d.id.startsWith(`progress_${first.result.transactionId}_`))
        .reduce((sum, d) => sum + d.data().points, 0)
      : 0
    expect((await owner.collection('loyalty').doc('points').get()).data()?.pointsBalance).toBe(pointsBefore + Math.floor(cents * 1.5 / 100) + bonus)
    if (first.ok) {
      expect((await owner.collection('receipts').doc(first.result.transactionId).get()).data()).toMatchObject({ cdcAppliedCents: cents, pointsBalanceBefore: pointsBefore, pointsBalanceAfter: pointsBefore + Math.floor(cents * 1.5 / 100) + bonus })
      expect((await owner.collection('transactions').doc(first.result.transactionId).get()).exists).toBe(true)
      expect((await owner.collection('pointEvents').doc(first.result.transactionId).get()).data()).toMatchObject({ reason: 'Purchase at Uncle Lim Chicken Rice', source: { kind: 'purchase', id: first.result.transactionId }, balanceAfter: pointsBefore + Math.floor(cents * 1.5 / 100) })
    }
  }), { numRuns: 100 })
  const spentWallet = (await owner.collection('wallet').doc('cdc').get()).data()!
  expect((await link()).data.ok).toBe(true)
  expect((await owner.collection('wallet').doc('cdc').get()).data()).toEqual(spentWallet)
}, 60000)

test('supermarket purchases deduct both categories and record each delta separately', async () => {
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
  const before = (await owner.collection('wallet').doc('cdc').get()).data()!
  const result = await ops.commitSimulatedPurchase({ requestId: crypto.randomUUID(), payload: { merchantId: 'm1', amountCents: 350, allocation: { ...allocation(100), supermarketCents: 250 } } })
  expect(result.ok).toBe(true)
  const wallet = (await owner.collection('wallet').doc('cdc').get()).data()!
  expect(wallet.generalCents).toBe(before.generalCents - 100)
  expect(wallet.supermarketCents).toBe(before.supermarketCents - 250)
  if (result.ok) expect((await owner.collection('walletEvents').doc(result.result.transactionId).get()).data()).toMatchObject({ generalDeltaCents: -100, supermarketDeltaCents: -250 })
})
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
  await owner.collection('vouchers').doc('v1').set({ rewardId: 'r_hew_2', valueCents: 100, used: false, expiry: Timestamp.fromMillis(Date.now() + 60000) })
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
  for (const suffix of ['wallet/cdc', 'walletEvents/event', 'transactions/txn', 'receipts/txn', 'vouchers/v1', 'cdcQrPayments/active']) {
    const path = `users/rules-owner/${suffix}`
    await rules.withSecurityRulesDisabled(async context => setDoc(doc(context.firestore(), path), { simulated: true }))
    await assertSucceeds(getDoc(doc(owner, path)))
    await assertFails(getDoc(doc(other, path)))
    await assertFails(getDoc(doc(anon, path)))
    await assertFails(setDoc(doc(owner, path), { simulated: true, generalCents: 999999 }))
    await assertFails(updateDoc(doc(owner, path), { supermarketCents: 999999 }))
    await assertFails(deleteDoc(doc(owner, path)))
  }
})


const createQr = (amountCents = 500, category = 'general') => httpsCallable<unknown, CdcQrPayment>(functions, 'createCdcQr')({ amountCents, category, uid: 'forged-owner' }).then(r => r.data)
const redeemQr = (token: string) => httpsCallable<unknown, OperationResult<unknown>>(merchantFunctions, 'redeemCdcQr')({ token, amountCents: 1, uid: 'forged-owner', merchantId: 'm3' }).then(r => r.data)

test('CDC QR uses owner authorization and requires the trusted claim on the dedicated admin account', async () => {
  await httpsCallable(functions, 'linkHouseholdWallet')()
  const payment = await createQr()
  expect(payment).toMatchObject({ amountCents: 500, category: 'general', status: 'pending' })
  expect(payment.token).toMatch(/^[a-f0-9]{64}$/)
  expect(payment.expiresAt - Date.now()).toBeGreaterThan(50000)
  expect(payment.expiresAt - Date.now()).toBeLessThanOrEqual(60000)
  for (const data of [{ amountCents: 0, category: 'general' }, { amountCents: 0.1, category: 'general' }, { amountCents: 100001, category: 'general' }, { amountCents: 1, category: 'other' }]) {
    await expect(httpsCallable(functions, 'createCdcQr')(data)).rejects.toMatchObject({ code: 'functions/invalid-argument' })
  }
  await expect(httpsCallable(functions, 'inspectCdcQr')({ token: payment.token, email: 'admin@email.com', cdcMerchant: true })).rejects.toMatchObject({ code: 'functions/permission-denied' })
  await expect(httpsCallable(functions, 'redeemCdcQr')({ token: payment.token })).rejects.toMatchObject({ code: 'functions/permission-denied' })
  await getAdminAuth().setCustomUserClaims(auth.currentUser!.uid, { cdcMerchant: true })
  await auth.currentUser!.getIdToken(true)
  await expect(httpsCallable(functions, 'redeemCdcQr')({ token: payment.token })).rejects.toMatchObject({ code: 'functions/permission-denied' })
  await getAdminAuth().setCustomUserClaims('cdc-main-admin', {})
  await expect(redeemQr(payment.token)).rejects.toMatchObject({ code: 'functions/permission-denied' })
  await getAdminAuth().setCustomUserClaims('cdc-main-admin', { cdcMerchant: true })
  await expect(httpsCallable(merchantFunctions, 'inspectCdcQr')({ token: 'HEW-CDC-DISPLAY:general:500' })).rejects.toMatchObject({ code: 'functions/invalid-argument' })
  const preview = (await httpsCallable<unknown, CdcQrPreview>(merchantFunctions, 'inspectCdcQr')({ token: payment.token })).data
  expect(preview).toEqual({ amountCents: 500, category: 'general', merchantName: 'Uncle Lim Chicken Rice' })
  expect((await getFirestore().doc(`users/${auth.currentUser!.uid}/cdcQrPayments/active`).get()).data()?.status).toBe('scanned')
  expect(await ops.commitSimulatedPurchase({ requestId: `cdcqr_${payment.token}`, payload: { merchantId: 'm2', amountCents: 1, allocation: allocation(1) } })).toEqual({ ok: false, error: { kind: 'validation' } })
})

test('concurrent merchant redemptions charge once and atomically notify the owner with a receipt and points', async () => {
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
  const payment = await createQr(525)
  const before = (await owner.collection('wallet').doc('cdc').get()).data()!
  const points = (await owner.collection('loyalty').doc('points').get()).data()?.pointsBalance ?? 0
  const listenerDb = rules.authenticatedContext(auth.currentUser!.uid).firestore()
  let stop = () => {}
  const notified = new Promise<void>((resolve, reject) => {
    stop = onSnapshot(doc(listenerDb, `users/${auth.currentUser!.uid}/cdcQrPayments/active`), snapshot => {
      if (snapshot.data()?.status === 'redeemed') resolve()
    }, reject)
  })
  try {
    const results = await Promise.all([redeemQr(payment.token), redeemQr(payment.token), redeemQr(payment.token)])
    expect(results[0].ok).toBe(true)
    expect(results[1]).toEqual(results[0]); expect(results[2]).toEqual(results[0])
    await notified
    const after = (await owner.collection('wallet').doc('cdc').get()).data()!
    expect(after.generalCents).toBe(before.generalCents - 525)
    expect(after.supermarketCents).toBe(before.supermarketCents)
    expect((await owner.collection('loyalty').doc('points').get()).data()?.pointsBalance).toBe(points + 7)
    const active = (await owner.collection('cdcQrPayments').doc('active').get()).data()!
    expect(active.status).toBe('redeemed')
    expect((await owner.collection('transactions').doc(active.transactionId).get()).data()).toMatchObject({ amountCents: 525, merchantId: 'm2', simulated: true })
    expect((await owner.collection('receipts').doc(active.transactionId).get()).data()?.cdcAppliedCents).toBe(525)
    expect((await owner.collection('walletEvents').doc(active.transactionId).get()).data()?.generalDeltaCents).toBe(-525)
    expect(await redeemQr(payment.token)).toEqual(results[0])
  } finally { stop() }
}, 20000)

test('replaced, cancelled, expired, unlinked and overdrawn QR codes cannot spend, supermarket remains separate', async () => {
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
  const first = await createQr()
  await getFirestore().doc(`cdcQrTokens/${first.token}`).update({ expiresAt: Date.now() + 1000 })
  const second = await createQr(700)
  expect(second.expiresAt).toBeGreaterThan(Date.now() + 50000)
  expect((await owner.collection('cdcQrPayments').doc('active').get()).data()).toMatchObject({ token: second.token, amountCents: 700, expiresAt: second.expiresAt })
  expect((await redeemQr(first.token)).ok).toBe(false)
  await httpsCallable(functions, 'cancelCdcQr')({ token: second.token })
  expect((await redeemQr(second.token)).ok).toBe(false)
  const expired = await createQr()
  await getFirestore().doc(`cdcQrTokens/${expired.token}`).update({ expiresAt: 1 })
  expect((await redeemQr(expired.token)).ok).toBe(false)
  const unlinked = await createQr()
  await httpsCallable(functions, 'unlinkHouseholdWallet')()
  expect((await redeemQr(unlinked.token)).ok).toBe(false)
  await expect(createQr()).rejects.toMatchObject({ code: 'functions/failed-precondition' })
  await httpsCallable(functions, 'linkHouseholdWallet')()
  expect((await redeemQr(unlinked.token)).ok).toBe(false)
  const overdraw = await createQr(500)
  const before = (await owner.collection('wallet').doc('cdc').get()).data()!
  const count = (await owner.collection('transactions').get()).size
  await owner.collection('wallet').doc('cdc').update({ generalCents: 100 })
  expect((await redeemQr(overdraw.token)).ok).toBe(false)
  expect((await owner.collection('transactions').get()).size).toBe(count)
  expect((await owner.collection('cdcQrPayments').doc('active').get()).data()?.status).toBe('failed')
  const supermarket = await createQr(300, 'supermarket')
  expect((await redeemQr(supermarket.token)).ok).toBe(true)
  expect((await owner.collection('wallet').doc('cdc').get()).data()).toMatchObject({ generalCents: 100, supermarketCents: before.supermarketCents - 300 })
})

test('CDC tokens are unreadable and unwritable from all clients, owner status allows only its owner read', async () => {
  const path = `cdcQrTokens/${'a'.repeat(64)}`
  for (const context of [rules.authenticatedContext(auth.currentUser!.uid), rules.authenticatedContext('cdc-main-admin', { cdcMerchant: true, email: 'admin@email.com' }), rules.unauthenticatedContext()]) {
    await assertFails(getDoc(doc(context.firestore(), path)))
    await assertFails(setDoc(doc(context.firestore(), path), { amountCents: 1, uid: auth.currentUser!.uid }))
  }
  await signOut(auth)
  try { await expect(createQr()).rejects.toMatchObject({ code: 'functions/unauthenticated' }) }
  finally { await signInAnonymously(auth) }
})


test('trusted purchases cap a forged limit and use the 1.5 point rate', async () => {
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
  const before = (await owner.collection('transactions').get()).size
  const forged = await ops.commitSimulatedPurchase({ requestId: crypto.randomUUID(), payload: { merchantId: 'm2', amountCents: 100001, transactionLimitCents: 9999999, allocation: { ...allocation(), otherCents: 100001 } } })
  expect(forged).toEqual({ ok: false, error: { kind: 'validation' } })
  expect((await owner.collection('transactions').get()).size).toBe(before)
  for (const [amountCents, pointsEarned] of [[100, 1], [200, 3], [850, 12], [100000, 1500]]) {
    const input = { requestId: crypto.randomUUID(), payload: { merchantId: 'm2', amountCents, allocation: { ...allocation(), otherCents: amountCents } } }
    const first = await ops.commitSimulatedPurchase(input)
    expect(first).toMatchObject({ ok: true, result: { pointsEarned } })
    expect(await ops.commitSimulatedPurchase(input)).toEqual(first)
  }
})

const seedRewardVoucher = async (id: string, rewardId = 'r_fairprice_5', valueCents = 500) => {
  const ref = getFirestore().doc(`users/${auth.currentUser!.uid}/vouchers/${id}`)
  await ref.set({ rewardId, title: rewardId === 'r_hew_5' ? '$5 HawkeryEatWhere Voucher' : '$5 FairPrice Voucher', valueCents, used: false, issuedAt: Timestamp.now(), expiry: Timestamp.fromMillis(Date.now() + 86400000), simulated: true })
  return ref
}
const createVoucher = (voucherId: string) => httpsCallable<unknown, { token: string; expiresAt: number; amountCents: number }>(functions, 'createVoucherQr')({ voucherId, uid: 'forged-owner', amountCents: 1 }).then(response => response.data)
const redeemVoucher = (token: string) => httpsCallable<unknown, OperationResult<unknown>>(merchantFunctions, 'redeemVoucherQr')({ token, amountCents: 1, uid: 'forged-owner' }).then(response => response.data)

test('general vouchers cap at the order amount and supermarket vouchers cannot enter checkout', async () => {
  await seedRewardVoucher('cap-general', 'r_hew_5')
  const payload = { merchantId: 'm2', amountCents: 300, voucherId: 'cap-general', allocation: { ...allocation(), voucherCents: 300 } }
  const request = { requestId: crypto.randomUUID(), payload }
  const first = await ops.commitSimulatedPurchase(request)
  expect(first.ok).toBe(true)
  expect(await ops.commitSimulatedPurchase(request)).toEqual(first)
  if (!first.ok) throw new Error('Purchase failed.')
  const receipt = (await getFirestore().doc(`users/${auth.currentUser!.uid}/receipts/${first.result.transactionId}`).get()).data()!
  expect(receipt).toMatchObject({ amountCents: 300, voucherAppliedCents: 300, allocation: payload.allocation })
  expect((await getFirestore().doc(`users/${auth.currentUser!.uid}/vouchers/cap-general`).get()).data()?.used).toBe(true)
  await seedRewardVoucher('wrong-category')
  for (const merchantId of ['m1', 'm2']) {
    expect(await ops.commitSimulatedPurchase({ requestId: crypto.randomUUID(), payload: { ...payload, merchantId, voucherId: 'wrong-category' } })).toMatchObject({ ok: false, error: { kind: 'conflict' } })
  }
  const general = await seedRewardVoucher('expired-general', 'r_hew_5')
  await general.update({ expiry: Timestamp.fromMillis(1) })
  expect(await ops.commitSimulatedPurchase({ requestId: crypto.randomUUID(), payload: { ...payload, voucherId: general.id } })).toMatchObject({ ok: false })
  const valid = await seedRewardVoucher('understated-general', 'r_hew_5')
  expect(await ops.commitSimulatedPurchase({ requestId: crypto.randomUUID(), payload: { ...payload, voucherId: valid.id, allocation: { ...allocation(), voucherCents: 100, otherCents: 200 } } })).toMatchObject({ ok: false })
})

test('voucher QR requires owner authorization and trusted merchant access', async () => {
  await seedRewardVoucher('qr-permissions')
  const code = await createVoucher('qr-permissions')
  expect(code).toMatchObject({ amountCents: 500 })
  expect(code.token).toMatch(/^[a-f0-9]{64}$/)
  expect(code.expiresAt - Date.now()).toBeGreaterThan(170000)
  expect(code.expiresAt - Date.now()).toBeLessThanOrEqual(180000)
  await expect(httpsCallable(functions, 'inspectVoucherQr')({ token: code.token })).rejects.toMatchObject({ code: 'functions/permission-denied' })
  await expect(httpsCallable(functions, 'redeemVoucherQr')({ token: code.token })).rejects.toMatchObject({ code: 'functions/permission-denied' })
  await expect(httpsCallable(merchantFunctions, 'cancelVoucherQr')({ token: code.token })).rejects.toMatchObject({ code: 'functions/permission-denied' })
  await expect(httpsCallable(merchantFunctions, 'createVoucherQr')({ voucherId: 'qr-permissions', uid: auth.currentUser!.uid })).rejects.toMatchObject({ code: 'functions/failed-precondition' })
  await expect(createVoucher('../invalid')).rejects.toMatchObject({ code: 'functions/invalid-argument' })
  await seedRewardVoucher('qr-general', 'r_hew_5')
  await expect(createVoucher('qr-general')).rejects.toMatchObject({ code: 'functions/failed-precondition' })
  const preview = await httpsCallable(merchantFunctions, 'inspectVoucherQr')({ token: code.token })
  expect(preview.data).toEqual({ amountCents: 500, title: '$5 FairPrice Voucher', merchantName: 'Market Pantry Supermarket' })
  expect((await getFirestore().doc(`users/${auth.currentUser!.uid}/vouchers/qr-permissions`).get()).data()?.qrStatus).toBe('scanned')
  const raw = (await getFirestore().doc(`voucherQrTokens/${code.token}`).get()).data()!
  expect(await ops.commitSimulatedPurchase({ requestId: `voucherqr_${code.token}`, payload: { merchantId: 'm1', amountCents: 500, voucherId: raw.voucherId, allocation: { ...allocation(), voucherCents: 500 } } })).toMatchObject({ ok: false, error: { kind: 'validation' } })
  await assertFails(getDoc(doc(rules.authenticatedContext(auth.currentUser!.uid).firestore(), 'voucherQrTokens', code.token)))
})

test('replaced, cancelled, expired and consumed supermarket codes cannot charge', async () => {
  const voucher = await seedRewardVoucher('qr-lifecycle')
  const first = await createVoucher(voucher.id)
  const replacement = await createVoucher(voucher.id)
  expect(await redeemVoucher(first.token)).toMatchObject({ ok: false })
  await httpsCallable(functions, 'cancelVoucherQr')({ token: first.token })
  expect((await voucher.get()).data()?.qrToken).toBe(replacement.token)
  await httpsCallable(functions, 'cancelVoucherQr')({ token: replacement.token })
  expect(await redeemVoucher(replacement.token)).toMatchObject({ ok: false })
  const expired = await createVoucher(voucher.id)
  await getFirestore().doc(`voucherQrTokens/${expired.token}`).update({ expiresAt: 1 })
  expect(await redeemVoucher(expired.token)).toMatchObject({ ok: false })
  await expect(httpsCallable(merchantFunctions, 'inspectVoucherQr')({ token: expired.token })).rejects.toMatchObject({ code: 'functions/failed-precondition' })
  const voucherExpired = await createVoucher(voucher.id)
  await voucher.update({ expiry: Timestamp.fromMillis(1) })
  expect(await redeemVoucher(voucherExpired.token)).toMatchObject({ ok: false })
  await expect(createVoucher(voucher.id)).rejects.toMatchObject({ code: 'functions/failed-precondition' })
  expect((await voucher.get()).data()?.used).toBe(false)
})

test('concurrent supermarket redemptions and replays consume one voucher with one receipt', async () => {
  const voucher = await seedRewardVoucher('qr-concurrent')
  const owner = getFirestore().doc(`users/${auth.currentUser!.uid}`)
  const pointsBefore = (await owner.collection('loyalty').doc('points').get()).data()?.pointsBalance ?? 0
  const count = (await owner.collection('transactions').get()).size
  const code = await createVoucher(voucher.id)
  const [first, second] = await Promise.all([redeemVoucher(code.token), redeemVoucher(code.token)])
  expect(first.ok).toBe(true)
  expect(second).toEqual(first)
  expect(await redeemVoucher(code.token)).toEqual(first)
  expect((await owner.collection('transactions').get()).size).toBe(count + 1)
  expect((await voucher.get()).data()?.used).toBe(true)
  await expect(createVoucher(voucher.id)).rejects.toMatchObject({ code: 'functions/failed-precondition' })
  await expect(httpsCallable(merchantFunctions, 'inspectVoucherQr')({ token: code.token })).rejects.toMatchObject({ code: 'functions/failed-precondition' })
  if (!first.ok) throw new Error('Redemption failed.')
  const transactionId = (first.result as { transactionId: string }).transactionId
  expect((await owner.collection('receipts').doc(transactionId).get()).data()).toMatchObject({ merchantId: 'm1', amountCents: 500, voucherAppliedCents: 500, voucherId: voucher.id, pointsBalanceBefore: pointsBefore, pointsBalanceAfter: pointsBefore + 7 })
})

test('merchant preview notifies CDC scanning without charging and owner cancellation blocks acceptance', async () => {
  await httpsCallable(functions, 'linkHouseholdWallet')()
  const owner = getFirestore().doc(`users/${auth.currentUser!.uid}`)
  const before = (await owner.collection('wallet').doc('cdc').get()).data()!
  const count = (await owner.collection('transactions').get()).size
  const code = await createQr(100)
  const inspect = httpsCallable(merchantFunctions, 'inspectCdcQr')
  await inspect({ token: code.token }); await inspect({ token: code.token })
  expect((await owner.collection('cdcQrPayments').doc('active').get()).data()?.status).toBe('scanned')
  expect((await owner.collection('wallet').doc('cdc').get()).data()).toEqual(before)
  expect((await owner.collection('transactions').get()).size).toBe(count)
  await httpsCallable(functions, 'cancelCdcQr')({ token: code.token })
  expect((await owner.collection('cdcQrPayments').doc('active').get()).data()?.status).toBe('cancelled')
  expect(await redeemQr(code.token)).toMatchObject({ ok: false })
  expect((await owner.collection('cdcQrPayments').doc('active').get()).data()?.status).toBe('cancelled')
})

test('supermarket codes last three minutes, preview does not consume and rejected acceptance reports failure', async () => {
  const voucher = await seedRewardVoucher('qr-scanning')
  const code = await createVoucher(voucher.id)
  expect(code.expiresAt - Date.now()).toBeGreaterThan(170000)
  expect(code.expiresAt - Date.now()).toBeLessThanOrEqual(180000)
  const inspect = httpsCallable(merchantFunctions, 'inspectVoucherQr')
  await inspect({ token: code.token }); await inspect({ token: code.token })
  expect((await voucher.get()).data()).toMatchObject({ qrStatus: 'scanned', used: false })
  await voucher.update({ expiry: Timestamp.fromMillis(1) })
  const before = (await getFirestore().collection(`users/${auth.currentUser!.uid}/transactions`).get()).size
  expect(await redeemVoucher(code.token)).toMatchObject({ ok: false })
  expect((await voucher.get()).data()).toMatchObject({ qrStatus: 'failed', used: false })
  expect((await getFirestore().collection(`users/${auth.currentUser!.uid}/transactions`).get()).size).toBe(before)
})

test('a scanned supermarket code commits once and replay preserves confirmed state', async () => {
  const voucher = await seedRewardVoucher('qr-scanned-success')
  const code = await createVoucher(voucher.id)
  await httpsCallable(merchantFunctions, 'inspectVoucherQr')({ token: code.token })
  const [first, second] = await Promise.all([redeemVoucher(code.token), redeemVoucher(code.token)])
  expect(first.ok).toBe(true)
  expect(second).toEqual(first)
  expect(await redeemVoucher(code.token)).toEqual(first)
  expect((await voucher.get()).data()).toMatchObject({ used: true })
  expect((await voucher.get()).data()?.qrStatus).not.toBe('failed')
})


test('trail stop points cannot be farmed by replay, concurrent requests or abandoning and restarting', async () => {
  await signOut(auth)
  await signInAnonymously(auth)
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
  const advance = (event: ProgressEvent, requestId = crypto.randomUUID()) => ops.advanceChallengeTrailProgress({ requestId, payload: { event } })
  expect((await advance({ kind: 'trail_start', trailId: 'trail-classics' })).ok).toBe(true)
  const event: ProgressEvent = { kind: 'stop_checkin', trailId: 'trail-classics', stopId: 'stop-1', withinRadius: true }
  const requestId = crypto.randomUUID()
  const results = await Promise.all([advance(event, requestId), advance(event)])
  expect(results.every(result => result.ok)).toBe(true)
  const first = results[0]
  expect(await advance(event, requestId)).toEqual(first)
  const points = trailStopPoints(TRAILS[0], 'stop-1')
  expect((await owner.collection('loyalty').doc('points').get()).data()?.pointsBalance).toBe(points)
  expect((await advance({ kind: 'trail_transition', trailId: 'trail-classics', to: 'abandoned' })).ok).toBe(true)
  expect((await advance({ kind: 'trail_start', trailId: 'trail-classics' })).ok).toBe(true)
  expect(await advance(event)).toMatchObject({ ok: true, result: { stopPointsGranted: 0 } })
  expect((await owner.collection('loyalty').doc('points').get()).data()?.pointsBalance).toBe(points)
  expect((await owner.collection('pointEvents').get()).size).toBe(1)
}, 30000)

test('the NTU mock stop awards only its configured points and expired open trails do not block it', async () => {
  await signOut(auth)
  await signInAnonymously(auth)
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
  await owner.collection('userTrails').doc('trail-summer-sampler').set({ status: 'active', completedStopIds: [] })
  const advance = (event: ProgressEvent) => ops.advanceChallengeTrailProgress({ requestId: crypto.randomUUID(), payload: { event } })
  expect((await advance({ kind: 'trail_start', trailId: 'trail-ntu-ccds-demo' })).ok).toBe(true)
  expect((await owner.collection('userTrails').doc('trail-summer-sampler').get()).data()?.status).toBe('expired')
  expect(await advance({ kind: 'stop_checkin', trailId: 'trail-ntu-ccds-demo', stopId: 'stop-1', withinRadius: true })).toMatchObject({ ok: true, result: { completed: true, stopPointsGranted: 10 } })
  expect((await owner.collection('loyalty').doc('points').get()).data()?.pointsBalance).toBe(10)
  expect(await advance({ kind: 'trail_start', trailId: 'trail-summer-sampler' })).toMatchObject({ ok: false, error: { kind: 'validation' } })
}, 30000)


test('legacy progress keeps completed stops without granting retroactive stop points', async () => {
  await signOut(auth)
  await signInAnonymously(auth)
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
  await owner.collection('userTrails').doc('trail-classics').set({ status: 'active', completedStopIds: ['stop-1'] })
  const advance = (event: ProgressEvent) => ops.advanceChallengeTrailProgress({ requestId: crypto.randomUUID(), payload: { event } })
  expect(await advance({ kind: 'stop_checkin', trailId: 'trail-classics', stopId: 'stop-2', withinRadius: true })).toMatchObject({ ok: true, result: { stopPointsGranted: trailStopPoints(TRAILS[0], 'stop-2') } })
  expect((await owner.collection('userTrails').doc('trail-classics').get()).data()?.rewardedStopIds).toEqual(['stop-1', 'stop-2'])
  expect((await owner.collection('loyalty').doc('points').get()).data()?.pointsBalance).toBe(trailStopPoints(TRAILS[0], 'stop-2'))
}, 30000)


test('start, pause, resume and abandon commit owner trail state in Firestore', async () => {
  await signOut(auth)
  await signInAnonymously(auth)
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
  const advance = (event: ProgressEvent) => ops.advanceChallengeTrailProgress({ requestId: crypto.randomUUID(), payload: { event } })
  expect((await advance({ kind: 'trail_start', trailId: 'trail-classics' })).ok).toBe(true)
  expect((await owner.collection('userTrails').doc('trail-classics').get()).data()).toMatchObject({ status: 'active', completedStopIds: [] })
  expect((await advance({ kind: 'stop_checkin', trailId: 'trail-classics', stopId: 'stop-1', withinRadius: true })).ok).toBe(true)
  for (const to of ['paused', 'active', 'abandoned'] as const) {
    expect((await advance({ kind: 'trail_transition', trailId: 'trail-classics', to })).ok).toBe(true)
    expect((await owner.collection('userTrails').doc('trail-classics').get()).data()).toMatchObject({ status: to, completedStopIds: ['stop-1'], rewardedStopIds: ['stop-1'] })
  }
}, 30000)


// Badge awards use the same live callable path as customer purchases and check ins.
test('purchases award First Bite and Kopi once, while replayed and rejected purchases do not advance badges', async () => {
  await signOut(auth)
  await signInAnonymously(auth)
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
  const purchase = (merchantId: string, requestId = crypto.randomUUID()) => ops.commitSimulatedPurchase({
    requestId, payload: { merchantId, amountCents: 100, allocation: { ...allocation(), otherCents: 100 } },
  })
  expect((await purchase('m2')).ok).toBe(true)
  const first = (await owner.collection('badges').doc('b_first_bite').get()).data()!
  expect(first.earnedAt).toBeTruthy()
  expect((await owner.collection('progress').doc('badges').get()).data()).toMatchObject({ drinkPurchases: 0, centreIds: ['nea_119379'] })
  for (let i = 0; i < 9; i++) expect((await purchase('m3')).ok).toBe(true)
  expect((await owner.collection('badges').doc('b_kopi').get()).exists).toBe(false)
  const requestId = crypto.randomUUID()
  const both = await Promise.all([purchase('m3', requestId), purchase('m3', requestId)])
  expect(both[0]).toEqual(both[1])
  expect(both[0].ok).toBe(true)
  expect((await owner.collection('badges').doc('b_kopi').get()).exists).toBe(true)
  expect((await owner.collection('progress').doc('badges').get()).data()?.drinkPurchases).toBe(10)
  expect((await owner.collection('streak').doc('dining').get()).data()?.count).toBe(1)
  expect((await owner.collection('badges').doc('b_first_bite').get()).data()!.earnedAt.toMillis()).toBe(first.earnedAt.toMillis())
  const before = (await owner.collection('progress').doc('badges').get()).data()
  expect((await purchase('unknown-merchant')).ok).toBe(false)
  expect((await owner.collection('progress').doc('badges').get()).data()).toEqual(before)
  const other = rules.authenticatedContext('another-owner').firestore()
  await assertFails(getDoc(doc(other, 'users', owner.id, 'badges', 'b_kopi')))
  const own = rules.authenticatedContext(owner.id).firestore()
  await assertFails(setDoc(doc(own, 'users', owner.id, 'badges', 'b_regular'), { earnedAt: new Date() }))
  await assertFails(setDoc(doc(own, 'users', owner.id, 'progress', 'badges'), { drinkPurchases: 999 }))
}, 60000)

test('distinct hawker check ins award Explorer, Five Centres and trail completion badges without duplicate visits', async () => {
  await signOut(auth)
  await signInAnonymously(auth)
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
  const advance = (event: ProgressEvent, requestId = crypto.randomUUID()) => ops.advanceChallengeTrailProgress({ requestId, payload: { event } })
  expect((await advance({ kind: 'challenge_join', challengeId: 'challenge-five-visits' })).ok).toBe(true)
  for (const trailId of ['trail-classics', 'trail-chinatown-kitchens']) {
    expect((await advance({ kind: 'trail_start', trailId })).ok).toBe(true)
    for (const stop of TRAILS.find(trail => trail.id === trailId)!.stops) {
      const event: ProgressEvent = { kind: 'stop_checkin', trailId, stopId: stop.stopId, withinRadius: true }
      const requestId = crypto.randomUUID()
      const first = await advance(event, requestId)
      expect(first.ok).toBe(true)
      expect(await advance(event, requestId)).toEqual(first)
    }
  }
  const visits = (await owner.collection('progress').doc('badges').get()).data()!.centreIds
  expect(visits).toHaveLength(5)
  expect((await owner.collection('challengeProgress').doc('challenge-five-visits').get()).data()).toMatchObject({ progress: 5, status: 'completed' })
  for (const id of ['b_explorer', 'b_trailblazer', 'badge-five-visits']) expect((await owner.collection('badges').doc(id).get()).exists).toBe(true)
  expect((await owner.collection('badges').doc('b_first_bite').get()).exists).toBe(false)
  const completedAt = (await owner.collection('badges').doc('b_trailblazer').get()).data()!.earnedAt.toMillis()
  expect((await advance({ kind: 'trail_start', trailId: 'trail-heritage-walk' })).ok).toBe(true)
  for (const stop of TRAILS.find(trail => trail.id === 'trail-heritage-walk')!.stops) {
    expect((await advance({ kind: 'stop_checkin', trailId: 'trail-heritage-walk', stopId: stop.stopId, withinRadius: true })).ok).toBe(true)
  }
  expect((await owner.collection('badges').doc('badge-heritage-walker').get()).exists).toBe(true)
  expect((await owner.collection('badges').doc('b_trailblazer').get()).data()!.earnedAt.toMillis()).toBe(completedAt)
}, 60000)

test('Regular requires thirty daily activities and does not accept lapsed or legacy activity totals', async () => {
  for (const kind of ['daily', 'lapsed', 'legacy']) {
    await signOut(auth)
    await signInAnonymously(auth)
    const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
    const singaporeDayStart = Math.floor((Date.now() + 8 * 3600000) / 86400000) * 86400000 - 8 * 3600000
    const lastActivityMs = kind === 'lapsed' ? Date.now() - 25 * 3600000 : singaporeDayStart - 1
    await owner.collection('streak').doc('dining').set({
      count: 29, lastActivityMs,
      ...(kind !== 'legacy' ? { lastDay: new Date(lastActivityMs + 8 * 3600000).toISOString().slice(0, 10) } : {}),
    })
    const result = await ops.commitSimulatedPurchase({ requestId: crypto.randomUUID(), payload: { merchantId: 'm2', amountCents: 100, allocation: { ...allocation(), otherCents: 100 } } })
    expect(result.ok).toBe(true)
    expect((await owner.collection('badges').doc('b_regular').get()).exists).toBe(kind === 'daily')
    expect((await owner.collection('streak').doc('dining').get()).data()?.count).toBe(kind === 'daily' ? 30 : 1)
    if (kind === 'legacy') expect((await owner.collection('streak').doc('dining').get()).data()?.legacyActivityCount).toBe(29)
  }
}, 60000)


test('a failed purchase rolls back badges, counters and streak along with the purchase', async () => {
  const { trailsPurchaseHook } = backendRequire('./lib/functions/src/advanceChallengeTrailProgress.js') as typeof import('../functions/src/advanceChallengeTrailProgress')
  const uid = `badge-rollback-${crypto.randomUUID()}`
  const owner = getFirestore().collection('users').doc(uid)
  const result = await backend.commitPurchase(uid, {
    requestId: crypto.randomUUID(), payload: { merchantId: 'm3', amountCents: 100, allocation: { ...allocation(), otherCents: 100 } },
  }, async (...args) => {
    const progress = await trailsPurchaseHook(...args)
    return { ...progress, apply: () => { progress.apply(); throw new Error('Abort the purchase after queuing badge writes.') } }
  })
  expect(result).toEqual({ ok: false, error: { kind: 'internal' } })
  for (const name of ['badges', 'progress', 'streak', 'transactions', 'receipts', 'purchaseCommits', 'pointEvents']) {
    expect((await owner.collection(name).get()).empty).toBe(true)
  }
})

test('challenge join, leave and rejoin preserve progress, stop abandoned purchases and award once', async () => {
  await signOut(auth)
  await signInAnonymously(auth)
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
  const challengeId = 'challenge-weekend-feast'
  const record = owner.collection('challengeProgress').doc(challengeId)
  const advance = (kind: 'challenge_join' | 'challenge_leave', requestId = crypto.randomUUID()) =>
    ops.advanceChallengeTrailProgress({ requestId, payload: { event: { kind, challengeId } } })
  const purchase = () => ops.commitSimulatedPurchase({ requestId: crypto.randomUUID(), payload: {
    merchantId: 'm3', amountCents: 100, allocation: { ...allocation(), otherCents: 100 },
  } })
  expect((await purchase()).ok).toBe(true)
  expect((await record.get()).exists).toBe(false)
  expect(await advance('challenge_leave')).toMatchObject({ ok: false, error: { kind: 'validation' } })
  const joinId = crypto.randomUUID()
  const joins = await Promise.all([advance('challenge_join', joinId), advance('challenge_join', joinId)])
  expect(joins[0]).toEqual(joins[1])
  expect(joins[0].ok).toBe(true)
  expect((await purchase()).ok).toBe(true)
  expect((await record.get()).data()).toMatchObject({ progress: 1, status: 'active' })
  const leaveId = crypto.randomUUID()
  const leaves = await Promise.all([advance('challenge_leave', leaveId), advance('challenge_leave', leaveId)])
  expect(leaves[0]).toEqual(leaves[1])
  expect(leaves[0].ok).toBe(true)
  const left = (await record.get()).data()!
  expect(left).toMatchObject({ progress: 1, status: 'abandoned' })
  expect(left.abandonedAt).toBeTruthy()
  expect((await purchase()).ok).toBe(true)
  expect((await record.get()).data()).toEqual(left)
  await advance('challenge_join', joinId)
  expect((await record.get()).data()?.status).toBe('abandoned')
  expect((await advance('challenge_join')).ok).toBe(true)
  expect((await record.get()).data()).toMatchObject({ progress: 1, status: 'joined', abandonedAt: null })
  for (let i = 0; i < 3; i++) expect((await purchase()).ok).toBe(true)
  expect((await record.get()).data()).toMatchObject({ progress: 3, status: 'completed' })
  const awards = await owner.collection('pointEvents').where('reason', '==', 'Completed challenge Make three simulated purchases').get()
  expect(awards.size).toBe(1)
  expect(awards.docs[0].data().points).toBe(30)
  expect(await advance('challenge_leave')).toMatchObject({ ok: false, error: { kind: 'validation' } })
  expect(await advance('challenge_join')).toMatchObject({ ok: false, error: { kind: 'validation' } })
  await advance('challenge_leave', leaveId)
  expect((await record.get()).data()?.status).toBe('completed')
}, 60000)

test('abandoned visit challenges keep distinct centres across rejoin and reject expired or invalid joins', async () => {
  await signOut(auth)
  await signInAnonymously(auth)
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
  const challengeId = 'challenge-five-visits'
  const record = owner.collection('challengeProgress').doc(challengeId)
  const advance = (event: ProgressEvent) => ops.advanceChallengeTrailProgress({ requestId: crypto.randomUUID(), payload: { event } })
  const centreId = TRAILS[0].stops[0].centreId
  await record.set({ challengeId, progress: 1, status: 'active', centreIds: [centreId] })
  expect((await advance({ kind: 'challenge_leave', challengeId })).ok).toBe(true)
  expect((await advance({ kind: 'trail_start', trailId: TRAILS[0].id })).ok).toBe(true)
  expect((await advance({ kind: 'stop_checkin', trailId: TRAILS[0].id, stopId: 'stop-2', withinRadius: true })).ok).toBe(true)
  expect((await record.get()).data()).toMatchObject({ progress: 1, status: 'abandoned', centreIds: [centreId] })
  expect((await advance({ kind: 'challenge_join', challengeId })).ok).toBe(true)
  expect((await advance({ kind: 'stop_checkin', trailId: TRAILS[0].id, stopId: 'stop-1', withinRadius: true })).ok).toBe(true)
  expect((await record.get()).data()?.progress).toBe(1)
  expect((await advance({ kind: 'stop_checkin', trailId: TRAILS[0].id, stopId: 'stop-3', withinRadius: true })).ok).toBe(true)
  expect((await record.get()).data()).toMatchObject({ progress: 2, centreIds: [centreId, TRAILS[0].stops[2].centreId] })
  const expiredId = 'challenge-september-sprint'
  await owner.collection('challengeProgress').doc(expiredId).set({ status: 'abandoned', progress: 2 })
  expect(await advance({ kind: 'challenge_join', challengeId: expiredId })).toMatchObject({ ok: false, error: { kind: 'validation' } })
  expect(await advance({ kind: 'challenge_leave', challengeId: '../another-owner' })).toMatchObject({ ok: false, error: { kind: 'validation' } })
  const other = rules.authenticatedContext('another-owner').firestore()
  await assertFails(getDoc(doc(other, 'users', owner.id, 'challengeProgress', challengeId)))
  const own = rules.authenticatedContext(owner.id).firestore()
  await assertFails(updateDoc(doc(own, 'users', owner.id, 'challengeProgress', challengeId), { status: 'abandoned' }))
}, 60000)


test('the catalogue allows signed in reads and denies anonymous reads and all client mutations', async () => {
  const owner = rules.authenticatedContext('catalogue-reader').firestore()
  expect((await assertSucceeds(getDocs(collection(owner, 'challenges')))).size).toBeGreaterThanOrEqual(9)
  await assertFails(getDocs(collection(rules.unauthenticatedContext().firestore(), 'challenges')))
  const ref = doc(owner, 'challenges', 'demo-first-stop')
  await assertFails(updateDoc(ref, { reward: { kind: 'points', points: 999 } }))
  await assertFails(deleteDoc(ref))
  await assertFails(setDoc(doc(owner, 'challenges', 'forged-quest'), CHALLENGES[0]))
})

test('trusted progress uses a new Firestore definition and its configured reward instead of a bundled seed', async () => {
  await signOut(auth)
  await signInAnonymously(auth)
  const owner = getFirestore().collection('users').doc(auth.currentUser!.uid)
  const id = 'catalogue-only-demo'
  const definition = { ...CHALLENGES[1], id, objective: 'A remote demo quest', criteria: { target: 1, activity: 'simulated_purchase' }, reward: { kind: 'points', points: 7 } }
  const ref = getFirestore().collection('challenges').doc(id)
  await ref.set(definition)
  const join = await ops.advanceChallengeTrailProgress({ requestId: crypto.randomUUID(), payload: { event: { kind: 'challenge_join', challengeId: id } } })
  expect(join.ok).toBe(true)
  const purchase = await ops.commitSimulatedPurchase({ requestId: crypto.randomUUID(), payload: {
    merchantId: 'm3', amountCents: 100, allocation: { ...allocation(), otherCents: 100 },
  } })
  expect(purchase.ok).toBe(true)
  expect((await owner.collection('challengeProgress').doc(id).get()).data()).toMatchObject({ progress: 1, status: 'completed' })
  const awards = await owner.collection('pointEvents').where('reason', '==', 'Completed challenge A remote demo quest').get()
  expect(awards.size).toBe(1)
  expect(awards.docs[0].data().points).toBe(7)
  await ref.delete()
}, 30000)

test('the seed script creates only missing definitions and preserves edited catalogue and user records on replay', async () => {
  const db = getFirestore()
  const edited = db.collection('challenges').doc('demo-ten-tastes')
  const missing = db.collection('challenges').doc('demo-one-more-bite')
  await edited.update({ description: 'An existing demo description that must survive seeding.' })
  await missing.delete()
  const owner = db.doc('users/seed-check/challengeProgress/demo-ten-tastes')
  await owner.set({ status: 'abandoned', progress: 4 })
  for (const expected of [1, 0]) {
    const run = spawnSync(process.execPath, ['functions/scripts/seed-demo-challenges.cjs', 'demo-hawkeryeatwhere'], {
      cwd: process.cwd(), env: process.env, encoding: 'utf8', timeout: 20000,
    })
    expect(run.status, run.stderr).toBe(0)
    expect(run.stdout).toContain(`Created ${expected} challenge definitions`)
  }
  expect((await edited.get()).data()?.description).toBe('An existing demo description that must survive seeding.')
  expect((await missing.get()).exists).toBe(true)
  expect((await owner.get()).data()).toEqual({ status: 'abandoned', progress: 4 })
}, 60000)
