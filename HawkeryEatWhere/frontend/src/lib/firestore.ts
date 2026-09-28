import { getFirestore } from 'firebase/firestore'
import { firebaseApp } from './firebase'

/** Firestore instance, or `null` until Firebase project configuration is supplied. */
export const db = firebaseApp ? getFirestore(firebaseApp) : null
