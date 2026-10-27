import { useEffect, useState, type FormEvent } from 'react'
import type { User } from 'firebase/auth'
import { auth } from '../../lib/firebase'
import { createAccountWithEmail, observeAuthState, signInWithEmail, signOutCurrentUser } from './authService'
import './auth.css'
import hawkeryEatWhereLogo from './assets/HawkeryEatWhere_Logo.png'

type AuthMode = 'sign-in' | 'register'

function getAuthErrorMessage(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''

  switch (code) {
    case 'auth/invalid-credential':
      return 'Email or password is incorrect'
    case 'auth/user-not-found':
      return 'This account does not exist'
    case 'auth/wrong-password':
      return 'Email or password is incorrect.'
    case 'auth/email-already-in-use':
      return 'An account already exists for this email.'
    case 'auth/invalid-email':
      return 'Enter a valid email address.'
    case 'auth/weak-password':
      return 'Choose a stronger password. Minimum 6 characters.'
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a little, then try again.'
    case 'auth/network-request-failed':
      return 'Connection failed. Check your internet and try again.'
    case 'auth/operation-not-allowed':
      return 'Email and password sign-in is not enabled for this Firebase project.'

    default:
      if (error instanceof Error && error.message.includes('Firebase Authentication is not configured')) {
        return error.message
      }
      return 'Authentication failed. Please try again.'
  }
}

function AuthScreen() {
  const [mode, setMode] = useState<AuthMode>('sign-in')
  const [email, setEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [displayNameError, setDisplayNameError] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [errorMessage, setErrorMessage] = useState(() => auth ? '' : 'Firebase Authentication is not configured. Check the VITE_FIREBASE_* settings.')
  const [successMessage, setSuccessMessage] = useState('')
  const [user, setUser] = useState<User | null>(null)

  useEffect(() => {
    if (!auth) return
    return observeAuthState(setUser)
  }, [])

  // Just an initializer to start the app with empty text boxes
  function selectMode(nextMode: AuthMode) {
    setMode(nextMode)
    setDisplayName('')
    setDisplayNameError('')
    setPassword('')
    setConfirmPassword('')
    setErrorMessage('')
    setSuccessMessage('')
  }

  // Function is to handle to user submit action when they perform a registration or login
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')
    setDisplayNameError('')

    const trimmedDisplayName = displayName.trim()
    if (mode === 'register' && (trimmedDisplayName.length < 1 || trimmedDisplayName.length > 50)) {
      setDisplayNameError('Enter a display name of 1 to 50 characters.')
      return
    }

    if (mode === 'register' && password !== confirmPassword) {
      setErrorMessage('Passwords do not match.')
      return
    }

    setPending(true)
    try {
      if (mode === 'register') {
        await createAccountWithEmail(email, password, trimmedDisplayName)
        setSuccessMessage('Your account is ready.')
      } else {
        await signInWithEmail(email, password)
        setSuccessMessage('You are signed in.')
      }
      setDisplayName('')
      setPassword('')
      setConfirmPassword('')
    } catch (error) {
      setErrorMessage(getAuthErrorMessage(error))
    } finally {
      setPending(false)
    }
  }

  // After the user clicks on the registration submit button, we show a new state that helps to
  // bring the user back to the login page
  async function handleBackToSignIn() {
    setPending(true)
    setErrorMessage('')
    try {
      await signOutCurrentUser()
      setMode('sign-in')
      setSuccessMessage('')
      setPassword('')
      setConfirmPassword('')
    } catch (error) {
      setErrorMessage(getAuthErrorMessage(error))
    } finally {
      setPending(false)
    }
  }

  // The main HTML UI for the login logout authentication screen
  return (
    <main className="auth-layout">
      <div className="auth-visual">
        <img
          src={hawkeryEatWhereLogo}
          alt="Illustrative design of the HawkeryEatWhere logo"
          fetchPriority="high"
        />
      </div>

      <section className="auth-main" aria-labelledby="brand-title">
        <div className="auth-content">
          <header className="auth-brand">
            <h1 id="brand-title">You must be hungry</h1>
            <p>Your next local favourite is just around the corner!</p>
          </header>

          {user ? (
            <div className="auth-success" role="status">
              <h2>{successMessage || 'You are signed in.'}</h2>
              <p>{user.email}</p>
              {successMessage === 'Your account is ready.' && (
                <>
                  {errorMessage && <p className="auth-message auth-error" role="alert">{errorMessage}</p>}
                  <button
                    className="auth-back-to-sign-in"
                    type="button"
                    onClick={handleBackToSignIn}
                    disabled={pending}
                  >
                    {pending ? 'Returning to sign in…' : 'Back to sign in'}
                  </button>
                </>
              )}
            </div>
          ) : (
            <section className="auth-form-section" aria-labelledby="form-title">
              <div className="auth-switch" role="group" aria-label="Choose account action">
                <button
                  type="button"
                  className={mode === 'sign-in' ? 'is-active' : ''}
                  aria-pressed={mode === 'sign-in'}
                  onClick={() => selectMode('sign-in')}
                  disabled={pending}
                >
                  Sign in
                </button>

                <button
                  type="button"
                  className={mode === 'register' ? 'is-active' : ''}
                  aria-pressed={mode === 'register'}
                  onClick={() => selectMode('register')}
                  disabled={pending}
                >
                  Create account
                </button>
              </div>

              <h2 id="form-title" key={mode} className="auth-form-title">
                {mode === 'sign-in' ? 'Welcome back' : 'Create your account'}
              </h2>

              <p className="auth-form-intro">
                {mode === 'sign-in'
                  ? 'Sign in to continue exploring.'
                  : 'Create an account to get started.'}
              </p>

              <form onSubmit={handleSubmit} aria-busy={pending}>
                <label htmlFor="email">Email address</label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  autoCapitalize="none"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  disabled={pending}
                />

                {mode === 'register' && (
                  <>
                    <label htmlFor="display-name">Display name</label>
                    <input
                      id="display-name"
                      name="display-name"
                      type="text"
                      autoComplete="nickname"
                      required
                      maxLength={50}
                      value={displayName}
                      onChange={(event) => setDisplayName(event.target.value)}
                      disabled={pending}
                      aria-invalid={displayNameError ? true : undefined}
                      aria-describedby={displayNameError ? 'display-name-error' : undefined}
                    />
                    {displayNameError && (
                      <p id="display-name-error" className="auth-message auth-error" role="alert">{displayNameError}</p>
                    )}
                  </>
                )}

                <label htmlFor="password">Password</label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={pending}
                />

                {mode === 'register' && (
                  <>
                    <label htmlFor="confirm-password">Confirm password</label>
                    <input
                      id="confirm-password"
                      name="confirm-password"
                      type="password"
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      disabled={pending}
                    />
                  </>
                )}

                {errorMessage && <p className="auth-message auth-error" role="alert">{errorMessage}</p>}
                {successMessage && <p className="auth-message auth-success-message" role="status">{successMessage}</p>}

                <button className="auth-submit" type="submit" disabled={pending}>
                  {pending && <span className="auth-spinner" aria-hidden="true" />}
                  {pending
                    ? mode === 'sign-in' ? 'Signing in…' : 'Creating account…'
                    : mode === 'sign-in' ? 'Sign in' : 'Create account'}
                </button>
              </form>
            </section>
          )}
        </div>
      </section>
    </main>
  )
}

export default AuthScreen
