import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { connectAuthEmulator, createUserWithEmailAndPassword, signOut, type Auth } from 'firebase/auth'
import { connectFirestoreEmulator, deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc, type Firestore } from 'firebase/firestore'
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions'

let rules: RulesTestEnvironment
let auth: Auth
let db: Firestore
let authService: typeof import('../src/features/auth/authService')
let profileService: typeof import('../src/features/auth/profileService')
let favouriteService: typeof import('../src/features/favourites/favouriteService')

beforeAll(async () => {
  vi.stubEnv('VITE_FIREBASE_API_KEY', 'demo-key')
  vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'demo-hawkeryeatwhere')

  const firebase = await import('../src/lib/firebase')
  const firestore = await import('../src/lib/firestore')
  if (!firebase.auth || !firestore.db) throw new Error('Firebase test configuration failed.')
  auth = firebase.auth
  db = firestore.db
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  connectFunctionsEmulator(getFunctions(firebase.firebaseApp), '127.0.0.1', 5001)

  rules = await initializeTestEnvironment({
    projectId: 'demo-hawkeryeatwhere',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') },
  })
  authService = await import('../src/features/auth/authService')
  profileService = await import('../src/features/auth/profileService')
  favouriteService = await import('../src/features/favourites/favouriteService')
}, 30000)

afterAll(async () => {
  if (auth) await signOut(auth)
  if (rules) await rules.cleanup()
  vi.unstubAllEnvs()
})

test('registration, name changes and favourites survive sign in', async () => {
  const email = 'alice@example.com'
  const first = await authService.createAccountWithEmail(email, 'password123', 'Alice Chosen')
  // The chosen display name is seeded, not the email, even though the auth listener fires
  // during registration and would otherwise win the create-once write with a nameless check.
  expect((await profileService.getUserProfile(first.user))?.displayName).toBe('Alice Chosen')

  await profileService.updateDisplayName(first.user, 'Alice')
  await favouriteService.addFavourite(first.user, 'nea_119477')
  const firstSavedAt = (await favouriteService.listFavourites(first.user))[0].savedAt
  await favouriteService.addFavourite(first.user, 'nea_119477')
  const favourites = await favouriteService.listFavourites(first.user)
  expect(favourites.map((item) => item.centreId)).toEqual(['nea_119477'])
  expect(favourites[0].savedAt.isEqual(firstSavedAt)).toBe(true)

  await authService.signOutCurrentUser()
  const next = await authService.signInWithEmail(email, 'password123')
  expect((await profileService.getUserProfile(next.user))?.displayName).toBe('Alice')
  await favouriteService.removeFavourite(next.user, 'nea_119477')
  expect(await favouriteService.listFavourites(next.user)).toEqual([])
})

// Property 2: Profile creation never overwrites.
// Validates: Requirements R2 AC3, R1 AC2
test('registration seeds the chosen name and a later sign in never overwrites it', async () => {
  await authService.signOutCurrentUser()
  const email = 'bob@example.com'
  const chosen = 'Bob Chosen'
  const created = await authService.createAccountWithEmail(email, 'password123', chosen)
  const uid = created.user.uid

  // The chosen name is stored under the user's uid, not the email.
  const profileRef = doc(db, 'users', uid)
  expect((await getDoc(profileRef)).data()?.displayName).toBe(chosen)

  // A first sign-in restore runs ensureUserProfile again but must not replace the chosen name.
  await authService.signOutCurrentUser()
  const next = await authService.signInWithEmail(email, 'password123')
  expect(next.user.uid).toBe(uid)
  expect((await getDoc(profileRef)).data()?.displayName).toBe(chosen)
  expect((await profileService.getUserProfile(next.user))?.displayName).toBe(chosen)
})

test('first sign in restores a missing profile', async () => {
  await authService.signOutCurrentUser()
  await createUserWithEmailAndPassword(auth, 'legacy@example.com', 'password123')
  await authService.signOutCurrentUser()

  const credential = await authService.signInWithEmail('legacy@example.com', 'password123')
  expect((await profileService.getUserProfile(credential.user))?.displayName).toBe('legacy@example.com')

  const observed = await new Promise<string | null>((resolve) => {
    const unsubscribe = authService.observeAuthState((user) => {
      unsubscribe()
      resolve(user?.uid ?? null)
    })
  })
  expect(observed).toBe(credential.user.uid)
})

test('rules reject cross user and protected writes', async () => {
  const alice = rules.authenticatedContext('rule-alice', { email: 'rule-alice@example.com' }).firestore()
  const bob = rules.authenticatedContext('rule-bob', { email: 'rule-bob@example.com' }).firestore()
  const stranger = rules.unauthenticatedContext().firestore()
  const profile = doc(alice, 'users', 'rule-alice')
  const favourite = doc(alice, 'users', 'rule-alice', 'favourites', 'nea_119477')

  await setDoc(profile, { displayName: 'rule-alice@example.com', createdAt: serverTimestamp() })
  await updateDoc(profile, { displayName: 'Alice' })
  await setDoc(favourite, { centreId: 'nea_119477', savedAt: serverTimestamp() })

  await assertFails(getDoc(doc(stranger, 'users', 'rule-alice')))
  await assertFails(getDoc(doc(bob, 'users', 'rule-alice')))
  await assertFails(updateDoc(doc(bob, 'users', 'rule-alice'), { displayName: 'Bob' }))
  await assertFails(getDoc(doc(bob, 'users', 'rule-alice', 'favourites', 'nea_119477')))
  await assertFails(deleteDoc(doc(bob, 'users', 'rule-alice', 'favourites', 'nea_119477')))
  await assertFails(updateDoc(profile, { createdAt: serverTimestamp() }))
  await assertFails(updateDoc(profile, { displayName: 123 }))
  await assertFails(setDoc(doc(alice, 'users', 'rule-alice', 'wallet', 'cdc'), { balance: 100 }))
})

test('rules enforce the 1 to 50 display name bound', async () => {
  const carol = rules.authenticatedContext('rule-carol', { email: 'rule-carol@example.com' }).firestore()
  const profile = doc(carol, 'users', 'rule-carol')

  // Accept a 50-character name on create.
  await assertSucceeds(setDoc(profile, { displayName: 'c'.repeat(50), createdAt: serverTimestamp() }))
  // Accept a 50-character name on update.
  await assertSucceeds(updateDoc(profile, { displayName: 'd'.repeat(50) }))
  // Reject a 51-character name on update.
  await assertFails(updateDoc(profile, { displayName: 'd'.repeat(51) }))
  // Reject an empty name on update.
  await assertFails(updateDoc(profile, { displayName: '' }))

  // Reject a 51-character name on create.
  const long = rules.authenticatedContext('rule-long', { email: 'rule-long@example.com' }).firestore()
  await assertFails(setDoc(doc(long, 'users', 'rule-long'), { displayName: 'e'.repeat(51), createdAt: serverTimestamp() }))
  // Reject an empty name on create.
  const empty = rules.authenticatedContext('rule-empty', { email: 'rule-empty@example.com' }).firestore()
  await assertFails(setDoc(doc(empty, 'users', 'rule-empty'), { displayName: '', createdAt: serverTimestamp() }))
})

test('owners can read Trail progress while client writes remain denied', async () => {
  const ownerId = 'trail-owner'
  const owner = rules.authenticatedContext(ownerId).firestore()
  const other = rules.authenticatedContext('trail-other').firestore()

  await rules.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'users', ownerId, 'userTrails', 'trail-classics'), { status: 'active' })
    await setDoc(doc(db, 'users', ownerId, 'challengeProgress', 'challenge-weekend-feast'), { progress: 1 })
    await setDoc(doc(db, 'users', ownerId, 'streak', 'dining'), { count: 1 })
  })

  for (const path of [
    ['users', ownerId, 'userTrails', 'trail-classics'],
    ['users', ownerId, 'challengeProgress', 'challenge-weekend-feast'],
    ['users', ownerId, 'streak', 'dining'],
  ] as const) {
    await assertSucceeds(getDoc(doc(owner, ...path)))
    await assertFails(getDoc(doc(other, ...path)))
    await assertFails(setDoc(doc(owner, ...path), { status: 'tampered' }))
  }
})

test('payment preferences persist per account and reject unsupported methods', async () => {
  await authService.signOutCurrentUser()
  const { user } = await authService.createAccountWithEmail('payment-preference@example.com', 'password123', 'Payment preference')
  const preferences = await import('../src/features/qrpayment/paymentPreferencesService')
  expect(await preferences.readDefaultPaymentMethod(user.uid)).toBeNull()
  await preferences.saveDefaultPaymentMethod(user.uid, 'Google Pay')
  expect(await preferences.readDefaultPaymentMethod(user.uid)).toBe('Google Pay')
  expect((await getDoc(doc(db, 'users', user.uid, 'preferences', 'payment'))).data()).toEqual({ defaultPaymentMethod: 'Google Pay' })
  await preferences.saveDefaultPaymentMethod(user.uid, 'PayNow')
  expect(await preferences.readDefaultPaymentMethod(user.uid)).toBe('PayNow')
  await authService.signOutCurrentUser()
  await authService.signInWithEmail('payment-preference@example.com', 'password123')
  expect(await preferences.readDefaultPaymentMethod(user.uid)).toBe('PayNow')
  await expect(preferences.saveDefaultPaymentMethod(user.uid, 'Cash' as never)).rejects.toThrow('supported')
  await expect(preferences.readDefaultPaymentMethod('another-account')).rejects.toThrow('Sign in')
  await authService.signOutCurrentUser()
  await expect(preferences.readDefaultPaymentMethod(user.uid)).rejects.toThrow('Sign in')
})

test('payment preference rules allow only the owner and exact supported preference schema', async () => {
  const owner = rules.authenticatedContext('preference-owner').firestore()
  const other = rules.authenticatedContext('preference-other').firestore()
  const stranger = rules.unauthenticatedContext().firestore()
  const path = ['users', 'preference-owner', 'preferences', 'payment'] as const
  const preference = doc(owner, ...path)
  for (const defaultPaymentMethod of ['Debit / Credit Card', 'Google Pay', 'Apple Pay', 'PayNow']) {
    await assertSucceeds(setDoc(preference, { defaultPaymentMethod }))
    await assertSucceeds(getDoc(preference))
  }
  await assertFails(setDoc(preference, { defaultPaymentMethod: 'Cash' }))
  await assertFails(setDoc(preference, {}))
  await assertFails(setDoc(preference, { defaultPaymentMethod: 'Google Pay', cardNumber: 'not-permitted' }))
  await assertFails(setDoc(doc(other, ...path), { defaultPaymentMethod: 'Google Pay' }))
  await assertFails(getDoc(doc(other, ...path)))
  await assertFails(getDoc(doc(stranger, ...path)))
  await assertFails(setDoc(doc(stranger, ...path), { defaultPaymentMethod: 'Google Pay' }))
})
