import {
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
  type UserCredential,
} from 'firebase/auth'

import { auth } from '../../lib/firebase'
import { ensureUserProfile } from './profileService'
import { resetDeviceLocationSession } from '../search/locationSession'
import { clearDirectionsCache } from '../search/directions'

const pendingProfiles = new Map<string, Promise<void>>()
// Names chosen at registration, stashed by uid so the auth listener (which fires the moment
// the identity is created, before createAccountWithEmail resumes) seeds the chosen name
// instead of the email. Without this the listener's nameless check can win the create-once race.
const chosenNames = new Map<string, string>()
// True while createAccountWithEmail is seeding a new profile. The auth listener fires the
// moment the identity is created; during that window it must let the create path own the
// create-once write (which carries the chosen name) rather than race it with a nameless check.
let registrationInFlight = false

// Share one profile check when registration and auth listeners run together.
// chosenDisplayName seeds a new profile on account creation; restore paths pass none.
function prepareProfile(user: User, chosenDisplayName?: string): Promise<void> {
  if (chosenDisplayName) chosenNames.set(user.uid, chosenDisplayName)

  const pending = pendingProfiles.get(user.uid)
  if (pending) return pending

  const name = chosenDisplayName ?? chosenNames.get(user.uid)
  const next = ensureUserProfile(user, name).finally(() => {
    pendingProfiles.delete(user.uid)
    chosenNames.delete(user.uid)
  })
  pendingProfiles.set(user.uid, next)
  return next
}

// Return configured Firebase Auth object, or explain why auth operations cannot run.
function getConfiguredAuth() {
  if (!auth) {
    throw new Error('Firebase Authentication is not configured. Check the VITE_FIREBASE_* settings.')
  }

  return auth
}

// Create Auth identity and its Firestore profile before reporting account creation.
export async function createAccountWithEmail(email: string, password: string, displayName: string): Promise<UserCredential> {
  registrationInFlight = true
  const credential = await createUserWithEmailAndPassword(getConfiguredAuth(), email, password)
  try {
    await prepareProfile(credential.user, displayName)
    return credential
  } catch (error) {
    // Remove an incomplete new identity. If cleanup fails, sign out so sign in can retry.
    try {
      await deleteUser(credential.user)
    } catch {
      await signOut(getConfiguredAuth())
    }
    throw new Error('Account profile could not be created. Please try again.', { cause: error })
  } finally {
    registrationInFlight = false
  }
}

// Restore a missing profile on sign in without replacing a changed display name.
export async function signInWithEmail(email: string, password: string): Promise<UserCredential> {
  const credential = await signInWithEmailAndPassword(getConfiguredAuth(), email, password)
  try {
    await prepareProfile(credential.user)
    return credential
  } catch (error) {
    await signOut(getConfiguredAuth())
    throw new Error('Account profile could not be loaded. Please try again.', { cause: error })
  }
}

// Sign out the currently authenticated Firebase user. Firebase errors propagate to the caller.
export function signOutCurrentUser(): Promise<void> {
  return signOut(getConfiguredAuth())
}

// Wait for the profile before exposing an authenticated session to the app.
export function observeAuthState(onChange: (user: User | null) => void): () => void {
  let generation = 0
  const unsubscribe = onAuthStateChanged(getConfiguredAuth(), (user) => {
    const current = ++generation
    if (!user) {
      resetDeviceLocationSession()
      clearDirectionsCache()
      onChange(null)
      return
    }

    // During registration the create path owns the create-once write and its chosen name.
    // Reuse its pending check if it has started; otherwise skip seeding here so a nameless
    // check never wins the race and stores the email.
    const check = registrationInFlight
      ? pendingProfiles.get(user.uid) ?? Promise.resolve()
      : prepareProfile(user)

    void check.then(
      () => { if (current === generation) onChange(user) },
      () => { if (current === generation) onChange(null) },
    )
  })

  return () => {
    generation++
    unsubscribe()
  }
}
