import type { User } from 'firebase/auth'
import { doc, getDoc, runTransaction, serverTimestamp, updateDoc, type Timestamp } from 'firebase/firestore'
import { db } from '../../lib/firestore'

export type UserProfile = {
  displayName: string
  createdAt: Timestamp
}

function profileRef(user: User) {
  if (!db) throw new Error('Firestore is not configured. Check the VITE_FIREBASE_* settings.')
  return doc(db, 'users', user.uid)
}

// Create a profile once. A later sign in must not replace a name chosen by the user.
// Seed with the chosen display name when supplied, otherwise fall back to the email.
export async function ensureUserProfile(user: User, chosenDisplayName?: string): Promise<void> {
  if (!user.email) throw new Error('An email address is required to create a profile.')

  const displayName = chosenDisplayName?.trim() || user.email
  const ref = profileRef(user)
  await runTransaction(ref.firestore, async (transaction) => {
    if ((await transaction.get(ref)).exists()) return
    transaction.set(ref, { displayName, createdAt: serverTimestamp() })
  })
}

// Return the signed in user's profile, or null if account setup is incomplete.
export async function getUserProfile(user: User): Promise<UserProfile | null> {
  const snapshot = await getDoc(profileRef(user))
  return snapshot.exists() ? snapshot.data() as UserProfile : null
}

// Only the display name may change. Firestore Rules repeat this validation.
export async function updateDisplayName(user: User, name: string): Promise<void> {
  const displayName = name.trim()
  if (!displayName || displayName.length > 50) {
    throw new Error('Display name must contain 1 to 50 characters.')
  }
  await updateDoc(profileRef(user), { displayName })
}
