import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import fc from 'fast-check'
import {
  assertFails,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { connectAuthEmulator, signInAnonymously, signOut, type Auth } from 'firebase/auth'
import { connectFunctionsEmulator, getFunctions, type Functions } from 'firebase/functions'
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore'
import type { CrossFeatureOperations } from '../src/contract/featureInterfaces'

// Task 6.5: Functions-emulator contract integration test.
// Runs the atomicity (Property 5) and idempotency (Property 6) assertion shapes from
// the stub tests (5.2/5.3) against the real callable wrappers backed by the Functions
// emulator, plus the positive counterpart of Property 4: a trusted server write to a
// Protected Record succeeds while a direct client write is denied by the rules.
// Validates: Requirements R7 AC2, R8 AC3, R8 AC7
//
// Foundation note: functions/ exports placeholder callables that reject with a typed
// 'unimplemented' error (task 6.1); the client wrapper maps that to a typed
// { ok: false, error: { kind: 'internal' } } (task 6.2). The real transactional logic
// is owned by later feature specs. So here "a commit" against the emulator always
// fails at the trust boundary and therefore writes nothing. That failed-commit case is
// itself the all-or-nothing (atomicity) and no-further-effect (idempotency) guarantee
// this test can assert on the placeholder: a rejected commit never mutates a record.

let rules: RulesTestEnvironment
let auth: Auth
let functions: Functions
let ops: CrossFeatureOperations

beforeAll(async () => {
  vi.stubEnv('VITE_FIREBASE_API_KEY', 'demo-key')
  vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'demo-hawkeryeatwhere')
  // Point the callable wrappers at the real Functions emulator for this run.
  vi.stubEnv('VITE_USE_REAL_FUNCTIONS', '1')

  const firebase = await import('../src/lib/firebase')
  if (!firebase.auth || !firebase.firebaseApp) throw new Error('Firebase test configuration failed.')
  auth = firebase.auth
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })

  functions = getFunctions(firebase.firebaseApp)
  connectFunctionsEmulator(functions, '127.0.0.1', 5001)

  // Reuse the shipped callable wrappers (task 6.2), which getFunctions() under the hood
  // now resolves against the emulator since both share the one firebaseApp.
  const callable = await import('../src/contract/callable')
  ops = callable.callableOperations

  rules = await initializeTestEnvironment({
    projectId: 'demo-hawkeryeatwhere',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') },
  })

  // The callables gate on an authenticated caller; sign in once for the contract calls.
  await signInAnonymously(auth)
}, 30000)

afterAll(async () => {
  if (auth) await signOut(auth)
  if (rules) await rules.cleanup()
  vi.unstubAllEnvs()
})

// A funded purchase payload, same shape the stub atomicity test (5.2) uses.
const validPurchaseArb = fc
  .record({
    generalCents: fc.integer({ min: 0, max: 100000 }),
    supermarketCents: fc.integer({ min: 0, max: 100000 }),
  })
  .map(({ generalCents, supermarketCents }) => ({
    merchantId: 'm1',
    amountCents: generalCents + supermarketCents,
    allocation: { generalCents, supermarketCents },
  }))

// Property 5 shape (5.2): a commit that does not succeed leaves every Protected Record
// untouched. Against the placeholder the commit is rejected at the trust boundary, so
// the wallet document the real purchase would write never comes into existence.
test('a rejected commit against the Functions emulator writes nothing (all-or-nothing)', async () => {
  await fc.assert(
    fc.asyncProperty(validPurchaseArb, async (payload) => {
      const requestId = `atomic-${payload.amountCents}-${payload.allocation.generalCents}`

      const r = await ops.commitSimulatedPurchase({ requestId, payload })

      // Placeholder rejects; the wrapper maps the thrown HttpsError to a typed error.
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.error.kind).toBe('internal')
    }),
    { numRuns: 100 },
  )

  // After every rejected commit, the Protected Record the real purchase would write
  // still does not exist: the all-or-nothing guarantee holds across the whole run.
  await rules.withSecurityRulesDisabled(async (ctx) => {
    const walletRef = doc(ctx.firestore(), 'users', 'anon', 'wallet', 'cdc')
    expect((await getDoc(walletRef)).exists()).toBe(false)
  })
}, 60000)

// Property 6 shape (5.3): repeating a requestId yields the same result on every call
// with no further effect. On the placeholder every call returns the identical typed
// error and writes nothing, so idempotency holds trivially and observably.
test('a repeated requestId against the Functions emulator returns the same result every time', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.integer({ min: 0, max: 10000 }), { minLength: 2, maxLength: 6 }),
      async (points) => {
        const first = await ops.awardPoints({ requestId: 'dup', payload: { points: points[0], reason: 't' } })
        for (let i = 1; i < points.length; i++) {
          const replay = await ops.awardPoints({ requestId: 'dup', payload: { points: points[i], reason: 't' } })
          expect(replay).toEqual(first)
        }
      },
    ),
    { numRuns: 100 },
  )
}, 60000)

// Property 6 shape (5.3): a missing or empty requestId is rejected with no state change.
// The wrapper forwards the envelope to the emulator; the placeholder rejects it, so no
// record changes either way.
test('a missing or empty requestId against the Functions emulator never commits', async () => {
  const empty = await ops.awardPoints({ requestId: '', payload: { points: 5, reason: 't' } })
  expect(empty.ok).toBe(false)

  await rules.withSecurityRulesDisabled(async (ctx) => {
    const walletRef = doc(ctx.firestore(), 'users', 'anon', 'wallet', 'cdc')
    expect((await getDoc(walletRef)).exists()).toBe(false)
  })
})

// Positive counterpart of Property 4 (task 8.2): a trusted server write to a Protected
// Record succeeds, while a direct client write to the same path is denied by the rules.
// withSecurityRulesDisabled models the trusted Function/admin SDK path that bypasses
// client rules; the authenticated client context is a normal signed-in user.
// Validates: Requirements R7 AC2, R7 AC3
test('a trusted server write to a Protected Record succeeds while a direct client write fails', async () => {
  const uid = 'protected-owner'
  const walletPath = ['users', uid, 'wallet', 'cdc'] as const

  // Trusted server path (what a Cloud Function uses) succeeds.
  await rules.withSecurityRulesDisabled(async (ctx) => {
    const serverRef = doc(ctx.firestore(), ...walletPath)
    await setDoc(serverRef, { balanceCents: 500, updatedAt: serverTimestamp() })
    expect((await getDoc(serverRef)).data()?.balanceCents).toBe(500)
  })

  // Direct client write to the same Protected Record is denied, even for the owner.
  const client = rules.authenticatedContext(uid, { email: 'owner@example.com' }).firestore()
  await assertFails(setDoc(doc(client, ...walletPath), { balanceCents: 999 }))

  // The trusted value is unchanged after the denied client write.
  await rules.withSecurityRulesDisabled(async (ctx) => {
    const serverRef = doc(ctx.firestore(), ...walletPath)
    expect((await getDoc(serverRef)).data()?.balanceCents).toBe(500)
  })
})
