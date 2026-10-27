import { afterAll, beforeAll, test } from 'vitest'
import { readFileSync } from 'node:fs'
import fc from 'fast-check'
import {
  initializeTestEnvironment,
  assertFails,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { deleteDoc, doc, getDoc, setDoc, updateDoc, type Firestore } from 'firebase/firestore'

// Property 4: Protected Records are not client-writable
// Validates: Requirements R7 AC1, R7 AC3, R8 AC5

let rules: RulesTestEnvironment
let authed: Firestore
let unauth: Firestore

beforeAll(async () => {
  rules = await initializeTestEnvironment({
    projectId: 'demo-hawkeryeatwhere',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') },
  })
  // Reuse one client per context across all iterations. Creating a fresh Firestore client
  // per iteration corrupts the SDK's in-memory collection-parent index under load, so the
  // handful of clients are built once here.
  authed = rules.authenticatedContext('attacker', { email: 'attacker@example.com' }).firestore()
  unauth = rules.unauthenticatedContext().firestore()
}, 30000)

afterAll(async () => {
  if (rules) await rules.cleanup()
})

// Collections reserved for Protected Records: CDC Wallet balance, Hawker Points,
// Reward Vouchers, Transactions, purchase/redeem receipts, Challenge/Trail Progress.
// None are granted any client access, so every path built from them hits the catch-all deny.
const protectedCollection = fc.constantFrom(
  'wallet',
  'points',
  'purchase',
  'redeem',
  'transactions',
  'vouchers',
  'receipts',
  'progress',
  'trailProgress',
)
// Firestore document ids built from safe characters [0-9a-f], so a generated
// segment is always a valid, non-empty, slash-free path element.
const segment = fc.string({
  minLength: 1,
  maxLength: 12,
  unit: fc.constantFrom(...'0123456789abcdef'.split('')),
})

// A Protected Record path: a reserved collection then a document id, optionally nested one level
// deeper so sub-collection paths are covered too. Each path has an even segment count (a document).
const protectedPathArb = fc
  .tuple(protectedCollection, segment, fc.option(fc.tuple(segment, segment), { nil: undefined }))
  .map(([col, id, nested]) => (nested ? [col, id, nested[0], nested[1]] : [col, id]))

function docFromSegments(db: Firestore, segments: string[]) {
  return doc(db, segments[0], ...segments.slice(1))
}

// A seeded Protected Record is left byte-for-byte unchanged after a denied client write, and a
// write to an unseeded path never creates it, for both authenticated and unauthenticated clients,
// across set/update/delete.
test('every direct client write to a Protected Record is denied, record unchanged', async () => {
  let n = 0
  await fc.assert(
    fc.asyncProperty(
      protectedPathArb,
      fc.boolean(),
      fc.constantFrom<'set' | 'update' | 'delete'>('set', 'update', 'delete'),
      fc.boolean(),
      async (segments, byAuthed, op, preexist) => {
        // Keep paths disjoint across iterations so a prior seed never aliases this one.
        const path = [...segments.slice(0, -1), `${segments[segments.length - 1]}-${n++}`]
        const sealed = { balance: 4200, by: 'trusted-function' }

        // Optionally seed the record through a trusted (admin) context, mimicking a Cloud Function.
        if (preexist) {
          await rules.withSecurityRulesDisabled(async (ctx) => {
            await setDoc(docFromSegments(ctx.firestore(), path), sealed)
          })
        }

        const db = byAuthed ? authed : unauth
        const ref = docFromSegments(db, path)
        if (op === 'set') await assertFails(setDoc(ref, { balance: 100 }))
        else if (op === 'update') await assertFails(updateDoc(ref, { balance: 100 }))
        else await assertFails(deleteDoc(ref))

        // Confirm unchanged: a seeded record keeps its sealed value, an unseeded one stays absent.
        await rules.withSecurityRulesDisabled(async (ctx) => {
          const snapshot = await getDoc(docFromSegments(ctx.firestore(), path))
          if (preexist) {
            if (!snapshot.exists() || JSON.stringify(snapshot.data()) !== JSON.stringify(sealed)) {
              throw new Error(`Protected Record ${path.join('/')} was changed by a client`)
            }
          } else if (snapshot.exists()) {
            throw new Error(`Protected Record ${path.join('/')} was created by a client`)
          }
        })
      },
    ),
    { numRuns: 100 },
  )
}, 60000)
