import { getApp, getApps, initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions'

// Local testing only. With VITE_USE_EMULATORS=true the app uses the emulators started by
// firebase emulators:start, which run this checkout's rules and Functions with throwaway data.
// The demo- project id makes Firebase refuse every call to a real project.
export const useEmulators = import.meta.env.VITE_USE_EMULATORS === 'true'
export const EMULATOR_PROJECT_ID = 'demo-hawkeryeatwhere'

// Vite exposes only VITE_-prefixed variables to browser code. These values
// identify the Firebase project; Firebase rules and backend checks protect data.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: useEmulators ? EMULATOR_PROJECT_ID : import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

// Keep the starter usable before a Firebase project is configured.
const hasFirebaseConfig = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId)
export const firebaseApp = hasFirebaseConfig
  ? getApps().length > 0
    ? getApp()
    : initializeApp(firebaseConfig)
  : null

export const auth = firebaseApp ? getAuth(firebaseApp) : null

// Ports match firebase.json. Firestore connects in src/lib/firestore.ts.
if (firebaseApp && auth && useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  // Every feature calls getFunctions(firebaseApp), which returns this same instance.
  connectFunctionsEmulator(getFunctions(firebaseApp), '127.0.0.1', 5001)
}
