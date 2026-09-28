import { useEffect, useState } from 'react'
import type { User } from 'firebase/auth'
import { auth } from './lib/firebase'
import { observeAuthState } from './features/auth/authService'
import AuthScreen from './features/auth/AuthScreen'
import HomeScreen from './features/home/HomeScreen'

function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined)

  useEffect(() => {
    if (!auth) return
    return observeAuthState(setUser)
  }, [])

  if (user) return <HomeScreen />
  if (auth && user === undefined) return null
  return <AuthScreen />
}

export default App
