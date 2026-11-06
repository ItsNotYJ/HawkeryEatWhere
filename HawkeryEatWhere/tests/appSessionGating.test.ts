// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { act } from 'react'
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { User } from 'firebase/auth'

// App session gating example tests.
// Requirements: R4 AC2 (deny non-auth surfaces until the session resolves),
// R4 AC3 (10-second fallback shows the Auth Entry Screen).
//
// App's gating is driven by two inputs: the user value delivered by observeAuthState
// (undefined while resolving, null signed-out, a value signed-in) and the 10s fallback
// timer. We mock the firebase lib (auth configured), observeAuthState (to drive the
// user states), and the two destination screens (so we assert which surface App chose,
// not their internals).

// Tell React this is an act() environment so state/effect flushes are applied synchronously.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let authCallback: ((user: User | null) => void) | undefined
const unsubscribe = vi.fn()

vi.mock('../src/lib/firebase', () => ({ auth: {} }))

vi.mock('../src/features/auth/authService', () => ({
  observeAuthState: (onChange: (user: User | null) => void) => {
    authCallback = onChange
    return unsubscribe
  },
}))

vi.mock('../src/features/trails/BadgeCelebration', () => ({ default: () => null }))

vi.mock('../src/features/auth/AuthScreen', () => ({
  default: () => createElement('div', { 'data-testid': 'auth-screen' }),
}))
vi.mock('../src/features/home/HomeScreen', () => ({
  default: () => createElement('div', { 'data-testid': 'home-screen' }),
}))
// Logo asset import must resolve to something harmless under the test transform.
vi.mock('../src/features/auth/assets/HawkeryEatWhere_Logo.png', () => ({ default: 'logo.png' }))

const { default: App } = await import('../src/App')

let container: HTMLElement
let root: Root

beforeEach(() => {
  authCallback = undefined
  unsubscribe.mockClear()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
})

function render() {
  act(() => {
    root.render(createElement(App))
  })
}

const has = (id: string) => Boolean(container.querySelector(`[data-testid="${id}"]`))
const loading = () => Boolean(container.querySelector('.session-loading'))

test('user undefined (resolving): shows loading, neither screen', () => {
  render()
  // observeAuthState has not called back, so user stays undefined and auth is configured.
  expect(loading()).toBe(true)
  expect(has('auth-screen')).toBe(false)
  expect(has('home-screen')).toBe(false)
})

test('user null (signed out): shows the Auth Entry Screen', () => {
  render()
  act(() => authCallback!(null))
  expect(has('auth-screen')).toBe(true)
  expect(has('home-screen')).toBe(false)
  expect(loading()).toBe(false)
})

test('user value (signed in): shows the main surface', () => {
  render()
  act(() => authCallback!({ uid: 'u1' } as User))
  expect(has('home-screen')).toBe(true)
  expect(has('auth-screen')).toBe(false)
  expect(loading()).toBe(false)
})

test('10-second fallback: shows the Auth Entry Screen when user stays undefined', () => {
  vi.useFakeTimers()
  render()
  // Still resolving right up to the deadline.
  expect(loading()).toBe(true)
  act(() => vi.advanceTimersByTime(10000))
  expect(has('auth-screen')).toBe(true)
  expect(loading()).toBe(false)
})

test('signing out removes protected screens and returns to authentication', () => {
  render()
  act(() => authCallback!({ uid: 'u1' } as User))
  expect(has('home-screen')).toBe(true)
  act(() => authCallback!(null))
  expect(has('home-screen')).toBe(false)
  expect(has('auth-screen')).toBe(true)
})
