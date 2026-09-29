import type { User } from 'firebase/auth'
import { collection, deleteDoc, doc, getDocs, runTransaction, serverTimestamp, type Timestamp } from 'firebase/firestore'
import { db } from '../../lib/firestore'

// Firestore stores only an ID and save time. Centre details come from the public data source.
export type Favourite = {
  centreId: string
  savedAt: Timestamp
}

function favouritesRef(user: User) {
  if (!db) throw new Error('Firestore is not configured. Check the VITE_FIREBASE_* settings.')
  return collection(db, 'users', user.uid, 'favourites')
}

function favouriteRef(user: User, centreId: string) {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(centreId)) {
    throw new Error('Invalid centre ID.')
  }
  return doc(favouritesRef(user), centreId)
}

// Save one centre ID for the authenticated user. Repeated adds keep the original save time.
// Reject an invalid ID or propagate a Firestore error so the UI keeps its previous state.
export async function addFavourite(user: User, centreId: string): Promise<void> {
  const ref = favouriteRef(user, centreId)
  await runTransaction(ref.firestore, async (transaction) => {
    if ((await transaction.get(ref)).exists()) return
    transaction.set(ref, { centreId, savedAt: serverTimestamp() })
  })
}

// Remove the selected centre from favourites owned by the authenticated user.
// An invalid ID or Firestore failure is reported to the caller.
export async function removeFavourite(user: User, centreId: string): Promise<void> {
  await deleteDoc(favouriteRef(user, centreId))
}

// Return every saved ID and timestamp owned by the authenticated user.
// Firestore errors are reported to the caller so it can offer retry.
export async function listFavourites(user: User): Promise<Favourite[]> {
  const snapshot = await getDocs(favouritesRef(user))
  return snapshot.docs.map((item) => item.data() as Favourite)
}
