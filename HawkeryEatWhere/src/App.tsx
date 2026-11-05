import { useEffect, useState } from 'react'
import type { User } from 'firebase/auth'
import { auth } from './lib/firebase'
import { observeAuthState } from './features/auth/authService'
import AuthScreen from './features/auth/AuthScreen'
import HomeScreen from './features/home/HomeScreen'
import BadgeCelebration from './features/trails/BadgeCelebration'
import hawkeryEatWhereLogo from './features/auth/assets/HawkeryEatWhere_Logo.png'
import './App.css'

function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [waited, setWaited] = useState(false)

  useEffect(() => {
    if (!auth) return
    const timer = setTimeout(() => setWaited(true), 10000)
    const unsubscribe = observeAuthState(setUser)
    return () => {
      clearTimeout(timer)
      unsubscribe?.()
    }
  }, [])

  // R4: deny every non-auth surface until the session resolves. While resolving
  // (user === undefined and auth configured), show a loading indicator and no
  // screen; after the 10-second fallback, stop waiting and show the Auth Entry Screen.
  const resolving = auth && user === undefined && !waited
  const screen = resolving ? (
    <div className="session-loading" role="status" aria-live="polite">
      <span className="session-spinner" aria-hidden="true" />
      <p>Loading…</p>
    </div>
  ) : user ? (
    <>
      <HomeScreen key={user.uid} />
      <BadgeCelebration key={`badges-${user.uid}`} uid={user.uid} />
    </>
  ) : (
    <AuthScreen />
  )

  return (
    <>
      <div className="mobile-app">{screen}</div>
      <main className="desktop-notice" aria-labelledby="desktop-notice-title">
        <img src={hawkeryEatWhereLogo} alt="HawkeryEatWhere logo" />
        <p className="desktop-notice-sorry">Sorry!</p>
        <h1 id="desktop-notice-title">HawkeryEatWhere is designed for mobile use.</h1>
        <p>Please open the application on a mobile device.</p>
      </main>
    </>
  )
}

export default App
