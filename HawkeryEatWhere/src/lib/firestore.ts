import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'
import { firebaseApp, useEmulators } from './firebase'

/** Firestore instance, or `null` until Firebase project configuration is supplied. */
export const db = firebaseApp ? getFirestore(firebaseApp) : null

// Local testing only, see useEmulators in src/lib/firebase.ts.
if (db && useEmulators) connectFirestoreEmulator(db, '127.0.0.1', 8080)
