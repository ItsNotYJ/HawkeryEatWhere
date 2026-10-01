import { useEffect, useState } from 'react'
import type { User } from 'firebase/auth'
import { auth } from './lib/firebase'
import { observeAuthState } from './features/auth/authService'
import AuthScreen from './features/auth/AuthScreen'
import HomeScreen from './features/home/HomeScreen'
import hawkeryEatWhereLogo from './features/auth/assets/HawkeryEatWhere_Logo.png'
import './App.css'

function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined)

  useEffect(() => {
    if (!auth) return
    return observeAuthState(setUser)
  }, [])

  const screen = auth && user === undefined ? null : user ? <HomeScreen /> : <AuthScreen />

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
