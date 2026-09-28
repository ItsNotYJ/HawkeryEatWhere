import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
  type UserCredential,
} from 'firebase/auth'

import { auth } from '../firebase' // retrieve the auth object from firebase.ts

// Return configured Firebase Auth object, or explain why auth operations cannot run.
function getConfiguredAuth() {
  if (!auth) {
    throw new Error('Firebase Authentication is not configured. Check the VITE_FIREBASE_* settings.')
  }

  return auth
}

// Create a Firebase email/password account. Firebase errors propagate to the caller.
export function createAccountWithEmail(email: string, password: string): Promise<UserCredential> {
  return createUserWithEmailAndPassword(getConfiguredAuth(), email, password)
}

// Sign in with an existing Firebase email/password account. Firebase errors propagate to the caller.
export function signInWithEmail(email: string, password: string): Promise<UserCredential> {
  return signInWithEmailAndPassword(getConfiguredAuth(), email, password)
}

// Sign out the currently authenticated Firebase user. Firebase errors propagate to the caller.
export function signOutCurrentUser(): Promise<void> {
  return signOut(getConfiguredAuth())
}

// Subscribe to Firebase session changes; returns an unsubscribe function for component cleanup.
export function observeAuthState(onChange: (user: User | null) => void): () => void {
  return onAuthStateChanged(getConfiguredAuth(), onChange)
}
