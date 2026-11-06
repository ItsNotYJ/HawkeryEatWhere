import { useEffect, useState } from 'react'
import { auth } from '../../lib/firebase'
import { getUserProfile } from './profileService'
import { signOutCurrentUser } from './authService'
import './settings.css'

export default function SettingsScreen() {
  const user = auth?.currentUser
  const [name, setName] = useState<string | null>(null)
  const [profileError, setProfileError] = useState('')
  const [logoutError, setLogoutError] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    if (!user) return
    void getUserProfile(user).then(profile => {
      if (!active) return
      if (profile) setName(profile.displayName)
      else setProfileError('Your username is unavailable.')
    }).catch(() => { if (active) setProfileError('Your username could not be loaded.') })
    return () => { active = false }
  }, [user, attempt])

  async function logout() {
    if (!window.confirm('Log out of HawkeryEatWhere?')) return
    setBusy(true)
    setLogoutError('')
    try { await signOutCurrentUser() }
    catch { setLogoutError('Logout failed. Please try again.'); setBusy(false) }
  }

  return <section className="settings-screen" aria-labelledby="settings-title">
    <h1 id="settings-title">Settings</h1>
    <h2>Your account</h2>
    <dl>
      <dt>Username</dt><dd>{name ?? (profileError ? 'Unavailable' : 'Loading…')}</dd>
      <dt>Email</dt><dd>{user?.email ?? 'Unavailable'}</dd>
    </dl>
    {profileError && <div role="status"><p>{profileError}</p><button type="button" onClick={() => { setProfileError(''); setAttempt(value => value + 1) }}>Retry username</button></div>}
    <button className="settings-logout" type="button" disabled={busy} aria-busy={busy} onClick={() => void logout()}>{busy ? 'Logging out…' : 'Logout'}</button>
    {logoutError && <p role="alert">{logoutError}</p>}
  </section>
}
