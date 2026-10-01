import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { connectAuthEmulator, createUserWithEmailAndPassword, signOut, type Auth } from 'firebase/auth'
import { connectFirestoreEmulator, deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc, type Firestore } from 'firebase/firestore'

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
