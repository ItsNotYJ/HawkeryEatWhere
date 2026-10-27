import { afterAll, beforeAll, test } from 'vitest'
import { readFileSync } from 'node:fs'
import fc from 'fast-check'
import {
  initializeTestEnvironment,
  assertFails,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { deleteDoc, doc, getDoc, setDoc, updateDoc, type Firestore } from 'firebase/firestore'

// Property 3: Ownership invariant
// Validates: Requirements R6 AC2, R6 AC3, R6 AC4

let rules: RulesTestEnvironment

beforeAll(async () => {
  rules = await initializeTestEnvironment({
    projectId: 'demo-hawkeryeatwhere',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') },
  })
}, 30000)

afterAll(async () => {
  if (rules) await rules.cleanup()
})

// Firestore uids/doc ids built from safe characters [0-9a-f], always a valid non-empty
// slash-free path element.
const idArb = fc.string({
  minLength: 1,
  maxLength: 12,
  unit: fc.constantFrom(...'0123456789abcdef'.split('')),
})

// Two distinct uids: an owner and someone else.
const uidPairArb = fc
  .tuple(idArb, idArb)
  .filter(([owner, other]) => owner !== other)

// An owner-scoped record: either the profile (users/{uid}) or a favourite
// (users/{uid}/favourites/{centreId}). Favourites rules grant read/create/delete only,
// profiles grant get/create/update only; a non-owner is denied on every one regardless.
type Kind = 'profile' | 'favourite'
const kindArb = fc.constantFrom<Kind>('profile', 'favourite')

function ownerRef(db: Firestore, kind: Kind, owner: string, centreId: string) {
  return kind === 'profile'
    ? doc(db, 'users', owner)
    : doc(db, 'users', owner, 'favourites', centreId)
}

function sealedFor(kind: Kind): Record<string, unknown> {
  return kind === 'profile'
    ? { displayName: 'owner-name', createdAt: 1 }
    : { centreId: 'nea_000000', savedAt: 1 }
}

// A record owned by `owner`, seeded through a trusted (admin) context, is left byte-for-byte
// unchanged after a denied get/create/update/delete by a non-owner or an unauthenticated client.
test('ownership invariant: non-owner and unauthenticated access is denied, record unchanged', async () => {
  let n = 0
  await fc.assert(
    fc.asyncProperty(
      uidPairArb,
      kindArb,
      idArb,
      fc.constantFrom<'get' | 'create' | 'update' | 'delete'>('get', 'create', 'update', 'delete'),
      fc.boolean(),
      async ([owner, other], kind, centre, op, byAuthed) => {
        // Keep owners disjoint across iterations so a prior seed never aliases this one.
        const ownerUid = `${owner}-${n++}`
        const centreId = `${centre}-x`
        const sealed = sealedFor(kind)

        // Seed the owner's record through a trusted (admin) context, bypassing rules.
        await rules.withSecurityRulesDisabled(async (ctx) => {
          await setDoc(ownerRef(ctx.firestore(), kind, ownerUid, centreId), sealed)
        })

        // The intruder is either a different authenticated user or an unauthenticated client.
        const intruder = byAuthed
          ? rules.authenticatedContext(`${other}-i${n}`, { email: `${other}@example.com` }).firestore()
          : rules.unauthenticatedContext().firestore()
        const ref = ownerRef(intruder, kind, ownerUid, centreId)

        if (op === 'get') await assertFails(getDoc(ref))
        else if (op === 'create') await assertFails(setDoc(ref, sealed))
        else if (op === 'update') await assertFails(updateDoc(ref, { displayName: 'hijacked' }))
        else await assertFails(deleteDoc(ref))

        // Confirm the owner's record is byte-for-byte unchanged.
        await rules.withSecurityRulesDisabled(async (ctx) => {
          const snapshot = await getDoc(ownerRef(ctx.firestore(), kind, ownerUid, centreId))
          if (!snapshot.exists() || JSON.stringify(snapshot.data()) !== JSON.stringify(sealed)) {
            throw new Error(`Owner record ${kind}/${ownerUid} was changed by a non-owner`)
          }
        })
      },
    ),
    { numRuns: 100 },
  )
}, 60000)
